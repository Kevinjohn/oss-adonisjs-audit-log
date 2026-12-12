/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { AssertionError } from 'node:assert'
import { InvalidArgumentsException, RuntimeException } from '@adonisjs/core/exceptions'
import type { Database } from '@adonisjs/lucid/database'
import { decodeAuditCursor, encodeAuditCursor } from './cursor.ts'
import { auditLogDebug } from './debug.ts'
import {
  mapDatabaseRowToRecord,
  readAffectedRowCount,
  readInsertedId,
  requireSupportedDialect,
} from './dialect.ts'
import { E_AUDIT_INVALID_CURSOR } from './errors.ts'
import { prepareAuditEvent, validateAuditActor, type PreparedAuditRow } from './event_validation.ts'
import { normalizeQueryTimestamp } from './timestamps.ts'
import type {
  AuditEventInput,
  AuditEventRecord,
  AuditIterateOptions,
  AuditListOptions,
  AuditListOrder,
  AuditListPage,
  AuditLogFakeHandle,
  AuditPruneOptions,
  AuditPruneResult,
  AuditQueryClient,
  AuditRecordOptions,
  AuditRecordResult,
  RecordedFakeEvent,
  ResolvedAuditLogConfig,
} from './types.ts'

const DEFAULT_LIST_LIMIT = 25
const MAX_LIST_LIMIT = 100
const DEFAULT_PRUNE_BATCH_SIZE = 1000
const MAX_PRUNE_BATCH_SIZE = 10_000
const DEFAULT_PRUNE_MAX_BATCHES = 100
const MAX_PRUNE_MAX_BATCHES = 1000
const MAX_BATCH_EVENTS = 500

function escapeLikePrefix(prefix: string): string {
  return prefix.replace(/[!%_]/g, (match) => `!${match}`)
}

function buildInsertPayload(row: PreparedAuditRow) {
  return {
    recorded_at: row.recorded_at,
    action: row.action,
    outcome: row.outcome,
    source: row.source,
    operation_id: row.operation_id,
    request_id: row.request_id,
    actor_kind: row.actor_kind,
    actor_id: row.actor_id,
    actor_incarnation: row.actor_incarnation,
    effective_actor_id: row.effective_actor_id,
    effective_actor_incarnation: row.effective_actor_incarnation,
    masquerade_mode_id: row.masquerade_mode_id,
    masquerade_access: row.masquerade_access,
    scope_type: row.scope_type,
    scope_id: row.scope_id,
    subject_type: row.subject_type,
    subject_id: row.subject_id,
    metadata: row.metadata_json,
  }
}

function mapPreparedRowToFakeRecord(row: PreparedAuditRow, id: string): AuditEventRecord {
  return {
    id,
    recordedAt: row.recorded_at,
    action: row.action,
    outcome: row.outcome,
    source: row.source,
    operationId: row.operation_id,
    requestId: row.request_id,
    actor: {
      kind: row.actor_kind,
      id: row.actor_id,
      incarnation: row.actor_incarnation,
    },
    effectiveActor:
      row.effective_actor_id !== null
        ? {
            id: row.effective_actor_id,
            incarnation: row.effective_actor_incarnation,
            modeId: row.masquerade_mode_id,
            access: row.masquerade_access,
          }
        : null,
    scope:
      row.scope_type !== null && row.scope_id !== null
        ? { type: row.scope_type, id: row.scope_id }
        : null,
    subject:
      row.subject_type !== null && row.subject_id !== null
        ? { type: row.subject_type, id: row.subject_id }
        : null,
    metadata: structuredClone(row.metadata_object),
  }
}

function matchesActionFilter(actual: string, filter: string): boolean {
  return filter.endsWith('.') ? actual.startsWith(filter) : actual === filter
}

interface FakeState {
  events: RecordedFakeEvent[]
  seenOperations: Set<string>
  nextId: number
}

/**
 * Explicit, transactional security and domain audit log backed by Lucid on SQLite and PostgreSQL 16.
 *
 * @example
 * ```ts
 * import { AuditLog, defineConfig } from '@kevinjohn/adonisjs-audit-log'
 *
 * const auditLog = new AuditLog(defineConfig(), db)
 * await auditLog.record({
 *   action: 'account.password.changed',
 *   outcome: 'succeeded',
 *   source: 'account-kit',
 *   actor: { kind: 'user', id: '42' },
 * })
 * ```
 */
export class AuditLog {
  readonly config: ResolvedAuditLogConfig
  #database: Database | undefined
  #fake: FakeState | undefined

  constructor(config: ResolvedAuditLogConfig, database?: Database) {
    this.config = config
    this.#database = database
  }

  /**
   * Detach the attached `Database` instance during application shutdown.
   *
   * @example
   * ```ts
   * auditLog.detach()
   * ```
   */
  detach(): void {
    this.#database = undefined
  }

  /**
   * Install an in-memory fake capture scope for tests, intercepting `record`, `recordMany`, and
   * `prune` after running full validation and redaction.
   *
   * @example
   * ```ts
   * using fake = auditLog.fake()
   * await auditLog.record({
   *   action: 'account.signed_in',
   *   outcome: 'succeeded',
   *   source: 'app',
   *   actor: { kind: 'user', id: '7' },
   * })
   * ```
   */
  fake(): AuditLogFakeHandle {
    const state: FakeState = { events: [], seenOperations: new Set(), nextId: 1 }
    this.#fake = state
    const restore = () => {
      if (this.#fake === state) this.#fake = undefined
    }
    const recorded = (action?: string): readonly RecordedFakeEvent[] => {
      if (action === undefined) return [...state.events]
      return state.events.filter((entry) => matchesActionFilter(entry.event.action, action))
    }
    return {
      get events() {
        return state.events
      },
      recorded,
      assertRecorded(action, predicate) {
        const candidates = recorded(action)
        const match = predicate ? candidates.find(predicate) : candidates[0]
        if (!match) {
          const observed =
            state.events.length === 0
              ? '(none)'
              : state.events.map((entry) => entry.event.action).join(', ')
          throw new AssertionError({
            message: `Expected audit event "${action}" to be recorded; observed: ${observed}`,
          })
        }
        return match
      },
      assertNotRecorded(action, predicate) {
        const candidates = recorded(action)
        const unexpected = predicate ? candidates.find(predicate) : candidates[0]
        if (unexpected) {
          throw new AssertionError({
            message: `Expected audit event "${action}" not to be recorded, but found "${unexpected.event.action}"`,
          })
        }
      },
      clear() {
        state.events.length = 0
        state.seenOperations.clear()
      },
      restore,
      [Symbol.dispose]: restore,
    }
  }

  /**
   * Restore normal database persistence if a fake scope is currently installed.
   *
   * @example
   * ```ts
   * auditLog.restore()
   * ```
   */
  restore(): void {
    this.#fake = undefined
  }

  /**
   * Validate, redact, and persist a single audit event.
   *
   * Pass `{ client: trx }` to participate atomically in an active Lucid transaction, or omit it
   * for denied/failed attempts that must survive a rolled-back domain transaction. When
   * `operationId` is supplied, duplicate `(source, operationId, action)` writes are idempotent
   * and return `{ kind: 'duplicate', id: null }` without aborting a PostgreSQL transaction.
   *
   * @throws `E_AUDIT_INVALID_EVENT` when event fields or metadata are invalid.
   * @throws `E_AUDIT_METADATA_TOO_LARGE` when serialized metadata exceeds `maxMetadataBytes`.
   * @throws `E_AUDIT_UNSUPPORTED_DIALECT` when invoked on an unsupported database dialect.
   *
   * @example
   * ```ts
   * const result = await auditLog.record(
   *   {
   *     action: 'membership.role.changed',
   *     outcome: 'succeeded',
   *     source: 'access-control',
   *     actor: { kind: 'user', id: '1' },
   *     scope: { type: 'team', id: '10' },
   *     subject: { type: 'user', id: '2' },
   *     metadata: { fromRole: 'member', toRole: 'admin' },
   *   },
   *   { client: trx }
   * )
   * ```
   */
  async record(
    event: AuditEventInput,
    options: AuditRecordOptions = {}
  ): Promise<AuditRecordResult> {
    const prepared = prepareAuditEvent(event, this.config)
    const fake = this.#fake
    if (fake) {
      return this.#recordIntoFake(fake, prepared, { transactional: options.client !== undefined })
    }
    const client = this.#resolveClient(options.client)
    requireSupportedDialect(client)
    return this.#insertRow(client, prepared)
  }

  /**
   * Validate, redact, and atomically persist multiple audit events (up to 500 per call).
   *
   * Every event is validated before any SQL runs. When no explicit `{ client }` is provided, the
   * batch executes inside its own database transaction so a mid-batch failure leaves no partial
   * writes.
   *
   * @throws `InvalidArgumentsException` when `events` is not an array or exceeds 500 entries.
   * @throws `E_AUDIT_INVALID_EVENT` or `E_AUDIT_METADATA_TOO_LARGE` when any item is invalid.
   *
   * @example
   * ```ts
   * const results = await auditLog.recordMany([eventOne, eventTwo], { client: trx })
   * ```
   */
  async recordMany(
    events: readonly AuditEventInput[],
    options: AuditRecordOptions = {}
  ): Promise<AuditRecordResult[]> {
    if (!Array.isArray(events)) {
      throw new InvalidArgumentsException('audit-log: events must be an array')
    }
    if (events.length > MAX_BATCH_EVENTS) {
      throw new InvalidArgumentsException(
        `audit-log: recordMany accepts at most ${MAX_BATCH_EVENTS} events per call`
      )
    }
    if (events.length === 0) return []

    const preparedRows = events.map((event) => prepareAuditEvent(event, this.config))
    const fake = this.#fake
    if (fake) {
      return preparedRows.map((row) =>
        this.#recordIntoFake(fake, row, { transactional: options.client !== undefined })
      )
    }

    if (options.client) {
      requireSupportedDialect(options.client)
      const results: AuditRecordResult[] = []
      for (const row of preparedRows) {
        results.push(await this.#insertRow(options.client, row))
      }
      return results
    }

    const client = this.#resolveClient()
    requireSupportedDialect(client)
    return client.transaction(async (trx) => {
      const results: AuditRecordResult[] = []
      for (const row of preparedRows) {
        results.push(await this.#insertRow(trx, row))
      }
      return results
    })
  }

  /**
   * Query audit events in deterministic `(recordedAt, id)` order using keyset cursor pagination.
   *
   * Defaults to `'desc'` (newest first) for activity feeds; pass `order: 'asc'` for chronological
   * timelines and incident investigations.
   *
   * @throws `InvalidArgumentsException` when `limit`, `order`, `from`, or `to` is invalid.
   * @throws `E_AUDIT_INVALID_CURSOR` when `cursor` is malformed, out of bounds, or mismatched with `order`.
   *
   * @example
   * ```ts
   * const page = await auditLog.list({
   *   scope: { type: 'team', id: '10' },
   *   actionPrefix: 'membership.',
   *   order: 'asc',
   *   limit: 25,
   * })
   * ```
   */
  async list(options: AuditListOptions = {}): Promise<AuditListPage> {
    const limit = options.limit ?? DEFAULT_LIST_LIMIT
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIST_LIMIT) {
      throw new InvalidArgumentsException(
        `audit-log: list limit must be an integer between 1 and ${MAX_LIST_LIMIT}`
      )
    }

    const order: AuditListOrder = options.order ?? 'desc'
    if (order !== 'asc' && order !== 'desc') {
      throw new InvalidArgumentsException("audit-log: list order must be 'asc' or 'desc'")
    }

    const decodedCursor =
      options.cursor !== undefined && options.cursor !== null
        ? decodeAuditCursor(options.cursor)
        : null
    if (decodedCursor !== null && decodedCursor.order !== order) {
      throw new E_AUDIT_INVALID_CURSOR('Pagination cursor order does not match query order')
    }

    const from =
      options.from !== undefined ? normalizeQueryTimestamp(options.from, 'from') : undefined
    const to = options.to !== undefined ? normalizeQueryTimestamp(options.to, 'to') : undefined

    const client = this.#resolveClient(options.client)
    const dialect = requireSupportedDialect(client)

    const query = client.from(this.config.tableName).select('*')

    if (options.scope !== undefined) {
      query.where('scope_type', options.scope.type).where('scope_id', String(options.scope.id))
    }
    if (options.actorKind !== undefined) {
      query.where('actor_kind', options.actorKind)
    }
    if (options.actorId !== undefined) {
      query.where('actor_id', String(options.actorId))
    }
    if (options.effectiveActorId !== undefined) {
      query.where('effective_actor_id', String(options.effectiveActorId))
    }
    if (options.subject !== undefined) {
      query
        .where('subject_type', options.subject.type)
        .where('subject_id', String(options.subject.id))
    }
    if (options.action !== undefined) {
      query.where('action', options.action)
    }
    if (options.actionPrefix !== undefined) {
      const escaped = escapeLikePrefix(options.actionPrefix)
      query.whereRaw(`action LIKE ? ESCAPE '!'`, [`${escaped}%`])
    }
    if (options.source !== undefined) {
      query.where('source', options.source)
    }
    if (options.outcome !== undefined) {
      query.where('outcome', options.outcome)
    }
    if (options.requestId !== undefined) {
      query.where('request_id', options.requestId)
    }
    if (options.operationId !== undefined) {
      query.where('operation_id', options.operationId)
    }
    if (from !== undefined) {
      query.where('recorded_at', '>=', from)
    }
    if (to !== undefined) {
      query.where('recorded_at', '<=', to)
    }
    if (decodedCursor !== null) {
      const comparator = order === 'asc' ? '>' : '<'
      query.where((builder) => {
        builder.where('recorded_at', comparator, decodedCursor.recordedAt).orWhere((tie) => {
          tie.where('recorded_at', decodedCursor.recordedAt)
          if (dialect === 'postgres') {
            tie.where('id', comparator, decodedCursor.id)
          } else {
            tie.whereRaw(`id ${comparator} CAST(? AS INTEGER)`, [decodedCursor.id])
          }
        })
      })
    }

    const rows = await query
      .orderBy('recorded_at', order)
      .orderBy('id', order)
      .limit(limit + 1)

    const hasMore = rows.length > limit
    const slice = hasMore ? rows.slice(0, limit) : rows
    const items = slice.map((row) => mapDatabaseRowToRecord(row))
    const lastItem = items.at(-1)
    const nextCursor =
      hasMore && lastItem
        ? encodeAuditCursor({ recordedAt: lastItem.recordedAt, id: lastItem.id, order })
        : null

    return { items, nextCursor, hasMore }
  }

  /**
   * Stream matching audit events with bounded memory using keyset cursor pagination.
   *
   * Validates options eagerly before returning the async generator. Defaults to `'desc'` order
   * (matching `list()`); pass `order: 'asc'` for chronological compliance exports or sync jobs.
   *
   * @throws `InvalidArgumentsException` when `batchSize`, `limit`, `order`, `from`, or `to` is invalid.
   *
   * @example
   * ```ts
   * for await (const event of auditLog.iterate({
   *   scope: { type: 'team', id: '10' },
   *   from: '2026-10-01T00:00:00.000Z',
   *   order: 'asc',
   * })) {
   *   process.stdout.write(`${JSON.stringify(event)}\n`)
   * }
   * ```
   */
  iterate(options: AuditIterateOptions = {}): AsyncGenerator<AuditEventRecord> {
    const batchSize = options.batchSize ?? MAX_LIST_LIMIT
    if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > MAX_LIST_LIMIT) {
      throw new InvalidArgumentsException(
        `audit-log: iterate batchSize must be an integer between 1 and ${MAX_LIST_LIMIT}`
      )
    }

    const totalLimit = options.limit
    if (totalLimit !== undefined && (!Number.isInteger(totalLimit) || totalLimit < 1)) {
      throw new InvalidArgumentsException('audit-log: iterate limit must be a positive integer')
    }

    const order: AuditListOrder = options.order ?? 'desc'
    if (order !== 'asc' && order !== 'desc') {
      throw new InvalidArgumentsException("audit-log: iterate order must be 'asc' or 'desc'")
    }

    const from =
      options.from !== undefined ? normalizeQueryTimestamp(options.from, 'from') : undefined
    const to = options.to !== undefined ? normalizeQueryTimestamp(options.to, 'to') : undefined

    const filters: Omit<AuditListOptions, 'limit' | 'cursor'> = {
      client: options.client,
      scope: options.scope,
      actorKind: options.actorKind,
      actorId: options.actorId,
      effectiveActorId: options.effectiveActorId,
      subject: options.subject,
      action: options.action,
      actionPrefix: options.actionPrefix,
      source: options.source,
      outcome: options.outcome,
      requestId: options.requestId,
      operationId: options.operationId,
      order,
      from,
      to,
    }
    return this.#iteratePages({
      filters,
      batchSize,
      totalLimit,
    })
  }

  async *#iteratePages(params: {
    filters: Omit<AuditListOptions, 'limit' | 'cursor'>
    batchSize: number
    totalLimit: number | undefined
  }): AsyncGenerator<AuditEventRecord> {
    let cursor: string | null = null
    let yielded = 0

    while (params.totalLimit === undefined || yielded < params.totalLimit) {
      const remaining =
        params.totalLimit === undefined ? params.batchSize : params.totalLimit - yielded
      const pageLimit = Math.min(params.batchSize, remaining)
      const page = await this.list({
        ...params.filters,
        limit: pageLimit,
        cursor,
      })

      for (const item of page.items) {
        yield item
        yielded += 1
        if (params.totalLimit !== undefined && yielded >= params.totalLimit) {
          return
        }
      }

      if (!page.hasMore || page.nextCursor === null) {
        return
      }
      cursor = page.nextCursor
    }
  }

  /**
   * Delete audit rows strictly older than a cutoff timestamp in bounded batches so neither
   * SQLite's single writer nor PostgreSQL WAL is locked by one unbounded delete.
   *
   * On PostgreSQL 16 each batch executes an atomic `FOR UPDATE SKIP LOCKED` delete CTE so
   * concurrent pruners never double-count or block each other.
   *
   * @throws `InvalidArgumentsException` when options are conflicting or out of range.
   * @throws `E_AUDIT_INVALID_EVENT` when `actor` is invalid.
   *
   * @example
   * ```ts
   * const summary = await auditLog.prune({ olderThanDays: 90, batchSize: 1000 })
   * ```
   */
  async prune(options: AuditPruneOptions = {}): Promise<AuditPruneResult> {
    if (options.before !== undefined && options.olderThanDays !== undefined) {
      throw new InvalidArgumentsException(
        'audit-log: specify either prune.before or prune.olderThanDays, not both'
      )
    }

    let cutoff: string
    if (options.before !== undefined) {
      cutoff = normalizeQueryTimestamp(options.before, 'before')
    } else {
      const days = options.olderThanDays ?? this.config.defaultRetentionDays
      if (!Number.isInteger(days) || days < 1 || days > 3650) {
        throw new InvalidArgumentsException(
          'audit-log: prune.olderThanDays must be an integer between 1 and 3650'
        )
      }
      cutoff = normalizeQueryTimestamp(this.config.clock().toUTC().minus({ days }), 'cutoff')
    }

    const batchSize = options.batchSize ?? DEFAULT_PRUNE_BATCH_SIZE
    if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > MAX_PRUNE_BATCH_SIZE) {
      throw new InvalidArgumentsException(
        `audit-log: prune.batchSize must be an integer between 1 and ${MAX_PRUNE_BATCH_SIZE}`
      )
    }

    const maxBatches = options.maxBatches ?? DEFAULT_PRUNE_MAX_BATCHES
    if (!Number.isInteger(maxBatches) || maxBatches < 1 || maxBatches > MAX_PRUNE_MAX_BATCHES) {
      throw new InvalidArgumentsException(
        `audit-log: prune.maxBatches must be an integer between 1 and ${MAX_PRUNE_MAX_BATCHES}`
      )
    }

    const shouldRecordReceipt = options.recordReceipt ?? true
    const receiptActor = options.actor ?? { kind: 'system' as const }
    if (shouldRecordReceipt) {
      // Validate receipt actor eagerly before any rows are deleted.
      validateAuditActor(receiptActor)
    }

    const fake = this.#fake
    if (fake) {
      return this.#pruneFake(fake, {
        cutoff,
        batchSize,
        maxBatches,
        shouldRecordReceipt,
        receiptActor,
        transactional: options.client !== undefined,
      })
    }

    const client = this.#resolveClient(options.client)
    const dialect = requireSupportedDialect(client)
    const table = this.config.tableName

    let deletedCount = 0
    let batches = 0
    let reachedBatchLimit = false

    while (batches < maxBatches) {
      let selectedCount = 0
      let deletedInBatch = 0

      if (dialect === 'postgres') {
        const raw: unknown = await client.rawQuery(
          `WITH doomed AS (` +
            `SELECT "id" FROM "${table}" ` +
            `WHERE "recorded_at" < ? ` +
            `ORDER BY "recorded_at" ASC, "id" ASC ` +
            `LIMIT ? ` +
            `FOR UPDATE SKIP LOCKED` +
            `) ` +
            `DELETE FROM "${table}" USING doomed ` +
            `WHERE "${table}"."id" = doomed."id" ` +
            `RETURNING "${table}"."id"`,
          [cutoff, batchSize]
        )
        deletedInBatch = readAffectedRowCount(raw)
        selectedCount = deletedInBatch
      } else {
        const candidateRows = await client
          .from(table)
          .select('id')
          .where('recorded_at', '<', cutoff)
          .orderBy('recorded_at', 'asc')
          .orderBy('id', 'asc')
          .limit(batchSize)

        selectedCount = candidateRows.length
        if (selectedCount === 0) break

        const ids = candidateRows.map((entry: Record<string, unknown>) => String(entry.id))
        const deleteResult: unknown = await client.from(table).whereIn('id', ids).delete()
        deletedInBatch = readAffectedRowCount(deleteResult)
      }

      if (selectedCount === 0) break

      deletedCount += deletedInBatch
      batches += 1

      if (selectedCount < batchSize) break
      if (batches === maxBatches) {
        const remaining = await client
          .from(table)
          .select('id')
          .where('recorded_at', '<', cutoff)
          .limit(1)
        reachedBatchLimit = remaining.length > 0
      }
    }

    let receiptId: string | null = null
    if (shouldRecordReceipt && deletedCount > 0) {
      const receipt = await this.record(
        {
          action: 'audit_log.pruned',
          outcome: 'succeeded',
          source: 'audit-log',
          actor: receiptActor,
          metadata: {
            cutoff,
            deletedCount,
            batches,
            reachedBatchLimit,
          },
        },
        { client }
      )
      receiptId = receipt.id
    }

    auditLogDebug('pruned %d rows across %d batches before %s', deletedCount, batches, cutoff)
    return { deletedCount, batches, reachedBatchLimit, cutoff, receiptId }
  }

  #pruneFake(
    fake: FakeState,
    params: {
      cutoff: string
      batchSize: number
      maxBatches: number
      shouldRecordReceipt: boolean
      receiptActor: AuditEventInput['actor']
      transactional: boolean
    }
  ): AuditPruneResult {
    const eligible = fake.events
      .filter((entry) => entry.event.recordedAt < params.cutoff)
      .sort((a, b) => a.event.recordedAt.localeCompare(b.event.recordedAt))
    const maxDeletes = params.batchSize * params.maxBatches
    const toDelete = eligible.slice(0, maxDeletes)
    const deletedIds = new Set(toDelete.map((entry) => entry.event.id))
    const deletedCount = toDelete.length
    const batches = deletedCount === 0 ? 0 : Math.ceil(deletedCount / params.batchSize)
    const reachedBatchLimit = eligible.length > maxDeletes

    if (deletedCount > 0) {
      fake.events = fake.events.filter((entry) => !deletedIds.has(entry.event.id))
    }

    let receiptId: string | null = null
    if (params.shouldRecordReceipt && deletedCount > 0) {
      const prepared = prepareAuditEvent(
        {
          action: 'audit_log.pruned',
          outcome: 'succeeded',
          source: 'audit-log',
          actor: params.receiptActor,
          metadata: {
            cutoff: params.cutoff,
            deletedCount,
            batches,
            reachedBatchLimit,
          },
        },
        this.config
      )
      const receipt = this.#recordIntoFake(fake, prepared, { transactional: params.transactional })
      receiptId = receipt.id
    }

    return { deletedCount, batches, reachedBatchLimit, cutoff: params.cutoff, receiptId }
  }

  #resolveClient(explicit?: AuditQueryClient): AuditQueryClient {
    if (explicit) return explicit
    if (!this.#database) {
      throw new RuntimeException(
        'audit-log: no Lucid database is attached; boot AuditLogProvider or pass { client }'
      )
    }
    return this.config.connection
      ? this.#database.connection(this.config.connection)
      : this.#database.connection()
  }

  #recordIntoFake(
    fake: FakeState,
    row: PreparedAuditRow,
    options: { transactional: boolean }
  ): AuditRecordResult {
    if (row.operation_id !== null) {
      const key = `${row.source}\0${row.operation_id}\0${row.action}`
      if (fake.seenOperations.has(key)) {
        return { kind: 'duplicate', id: null }
      }
      fake.seenOperations.add(key)
    }
    const id = String(fake.nextId++)
    fake.events.push({
      event: mapPreparedRowToFakeRecord(row, id),
      transactional: options.transactional,
    })
    return { kind: 'recorded', id }
  }

  async #insertRow(client: AuditQueryClient, row: PreparedAuditRow): Promise<AuditRecordResult> {
    const payload = buildInsertPayload(row)
    const table = this.config.tableName

    if (row.operation_id !== null) {
      const dialect = requireSupportedDialect(client)
      const insertSql =
        dialect === 'postgres'
          ? `INSERT INTO "${table}" (` +
            `"recorded_at","action","outcome","source","operation_id","request_id",` +
            `"actor_kind","actor_id","actor_incarnation","effective_actor_id",` +
            `"effective_actor_incarnation","masquerade_mode_id","masquerade_access",` +
            `"scope_type","scope_id","subject_type","subject_id","metadata"` +
            `) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?::jsonb) ` +
            `ON CONFLICT ("source","operation_id","action") WHERE "operation_id" IS NOT NULL ` +
            `DO NOTHING RETURNING "id"`
          : `INSERT INTO "${table}" (` +
            `"recorded_at","action","outcome","source","operation_id","request_id",` +
            `"actor_kind","actor_id","actor_incarnation","effective_actor_id",` +
            `"effective_actor_incarnation","masquerade_mode_id","masquerade_access",` +
            `"scope_type","scope_id","subject_type","subject_id","metadata"` +
            `) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ` +
            `ON CONFLICT ("source","operation_id","action") WHERE "operation_id" IS NOT NULL ` +
            `DO NOTHING RETURNING "id"`

      const bindings = [
        payload.recorded_at,
        payload.action,
        payload.outcome,
        payload.source,
        payload.operation_id,
        payload.request_id,
        payload.actor_kind,
        payload.actor_id,
        payload.actor_incarnation,
        payload.effective_actor_id,
        payload.effective_actor_incarnation,
        payload.masquerade_mode_id,
        payload.masquerade_access,
        payload.scope_type,
        payload.scope_id,
        payload.subject_type,
        payload.subject_id,
        payload.metadata,
      ]
      // Safe: SQLite and PostgreSQL parameter bindings accept null for nullable columns; Lucid's RawQueryBindings type omits null.
      const raw: unknown = await client.rawQuery(
        insertSql,
        bindings as unknown as Parameters<AuditQueryClient['rawQuery']>[1]
      )
      const rows = Array.isArray(raw)
        ? raw
        : typeof raw === 'object' && raw !== null && 'rows' in raw
          ? Reflect.get(raw, 'rows')
          : []
      const id = readInsertedId(rows)
      if (id === null) {
        auditLogDebug('deduplicated %s (%s)', row.action, row.operation_id)
        return { kind: 'duplicate', id: null }
      }
      auditLogDebug('recorded %s id=%s', row.action, id)
      return { kind: 'recorded', id }
    }

    const inserted: unknown = await client.table(table).insert(payload).returning('id')
    const id = readInsertedId(inserted)
    if (id === null) {
      throw new RuntimeException('audit-log: database insert did not return an audit event id')
    }
    auditLogDebug('recorded %s id=%s', row.action, id)
    return { kind: 'recorded', id }
  }
}
