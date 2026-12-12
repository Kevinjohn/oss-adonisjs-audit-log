/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { once } from 'node:events'
import { createWriteStream } from 'node:fs'
import { finished } from 'node:stream/promises'
import { BaseCommand, flags } from '@adonisjs/core/ace'
import { InvalidArgumentsException } from '@adonisjs/core/exceptions'
import type {
  AuditActorKind,
  AuditIterateOptions,
  AuditListOrder,
  AuditOutcome,
} from '../src/types.ts'

function parseOrderFlag(raw: string): AuditListOrder {
  if (raw === 'asc' || raw === 'desc') return raw
  throw new InvalidArgumentsException("audit-log: --order must be 'asc' or 'desc'")
}

function parseActorKindFlag(raw: string | undefined): AuditActorKind | undefined {
  if (raw === undefined) return undefined
  if (raw === 'user' || raw === 'operator' || raw === 'system' || raw === 'anonymous') return raw
  throw new InvalidArgumentsException(
    "audit-log: --actor-kind must be 'user', 'operator', 'system', or 'anonymous'"
  )
}

function parseOutcomeFlag(raw: string | undefined): AuditOutcome | undefined {
  if (raw === undefined) return undefined
  if (raw === 'succeeded' || raw === 'denied' || raw === 'failed') return raw
  throw new InvalidArgumentsException(
    "audit-log: --outcome must be 'succeeded', 'denied', or 'failed'"
  )
}

function parsePairFlag(
  type: string | undefined,
  id: string | undefined,
  label: string
): { type: string; id: string } | undefined {
  if (type === undefined && id === undefined) return undefined
  if (!type || !id) {
    throw new InvalidArgumentsException(
      `audit-log: --${label}-type and --${label}-id must be provided together`
    )
  }
  return { type, id }
}

/**
 * `node ace audit-log:export [filters] [--order=asc|desc] [--batch-size=<n>] [--limit=<n>]
 * [--output=<path>]`: stream matching audit events as newline-delimited JSON (NDJSON).
 */
export default class AuditLogExport extends BaseCommand {
  static commandName = 'audit-log:export'
  static description = 'Export audit log events as newline-delimited JSON (NDJSON)'
  static options = { startApp: true }

  @flags.string({
    description: 'Sort direction: asc (chronological, default) or desc (newest first)',
    default: 'asc',
  })
  declare order: string

  @flags.string({
    description: 'Inclusive lower bound ISO-8601 timestamp (UTC or explicit offset)',
  })
  declare from?: string

  @flags.string({
    description: 'Inclusive upper bound ISO-8601 timestamp (UTC or explicit offset)',
  })
  declare to?: string

  @flags.string({ description: 'Filter by scope type (requires --scope-id)' })
  declare scopeType?: string

  @flags.string({ description: 'Filter by scope identifier (requires --scope-type)' })
  declare scopeId?: string

  @flags.string({ description: 'Filter by subject type (requires --subject-id)' })
  declare subjectType?: string

  @flags.string({ description: 'Filter by subject identifier (requires --subject-type)' })
  declare subjectId?: string

  @flags.string({ description: 'Filter by actor kind (user, operator, system, anonymous)' })
  declare actorKind?: string

  @flags.string({ description: 'Filter by actor identifier' })
  declare actorId?: string

  @flags.string({ description: 'Filter by effective actor identifier (masquerade target)' })
  declare effectiveActorId?: string

  @flags.string({ description: 'Filter by exact action name' })
  declare action?: string

  @flags.string({ description: 'Filter by dotted action prefix (e.g. account.)' })
  declare actionPrefix?: string

  @flags.string({ description: 'Filter by producer namespace' })
  declare source?: string

  @flags.string({ description: 'Filter by outcome (succeeded, denied, failed)' })
  declare outcome?: string

  @flags.string({ description: 'Filter by request identifier' })
  declare requestId?: string

  @flags.string({ description: 'Filter by operation identifier' })
  declare operationId?: string

  @flags.number({ description: 'Rows fetched per keyset page (1 to 100, default 100)' })
  declare batchSize?: number

  @flags.number({ description: 'Maximum total number of events to export' })
  declare limit?: number

  @flags.string({ description: 'Write NDJSON output to a file path instead of stdout' })
  declare output?: string

  async run(): Promise<void> {
    const iterateOptions: AuditIterateOptions = {
      order: parseOrderFlag(this.order),
      from: this.from,
      to: this.to,
      scope: parsePairFlag(this.scopeType, this.scopeId, 'scope'),
      subject: parsePairFlag(this.subjectType, this.subjectId, 'subject'),
      actorKind: parseActorKindFlag(this.actorKind),
      actorId: this.actorId,
      effectiveActorId: this.effectiveActorId,
      action: this.action,
      actionPrefix: this.actionPrefix,
      source: this.source,
      outcome: parseOutcomeFlag(this.outcome),
      requestId: this.requestId,
      operationId: this.operationId,
      batchSize: this.batchSize,
      limit: this.limit,
    }

    const auditLog = await this.app.container.make('audit_log.manager')
    // Validate iterate options eagerly before opening any output file.
    const events = auditLog.iterate(iterateOptions)

    if (this.output !== undefined) {
      if (this.output.trim().length === 0) {
        throw new InvalidArgumentsException('audit-log: --output path must not be empty')
      }
      const stream = createWriteStream(this.output, { encoding: 'utf8' })
      await once(stream, 'open')
      let exportedCount = 0
      try {
        for await (const event of events) {
          const line = `${JSON.stringify(event)}\n`
          if (!stream.write(line)) {
            await once(stream, 'drain')
          }
          exportedCount += 1
        }
        stream.end()
        await finished(stream)
      } catch (error) {
        stream.destroy()
        throw error
      }
      this.logger.success(`Exported ${exportedCount} audit event(s) to ${this.output}`)
      return
    }

    for await (const event of events) {
      this.logger.log(JSON.stringify(event))
    }
  }
}
