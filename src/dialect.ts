/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { RuntimeException } from '@adonisjs/core/exceptions'
import { E_AUDIT_UNSUPPORTED_DIALECT } from './errors.ts'
import { isAuditActorKind, isAuditMasqueradeAccess, isAuditOutcome } from './event_validation.ts'
import { readStoredTimestamp } from './timestamps.ts'
import type {
  AuditEventRecord,
  AuditMasqueradeAccess,
  AuditMetadata,
  AuditQueryClient,
} from './types.ts'

/** Supported Lucid SQL dialect identifiers. */
export type SupportedDialect = 'sqlite3' | 'better-sqlite3' | 'postgres'

const SUPPORTED_DIALECTS: ReadonlySet<string> = new Set(['sqlite3', 'better-sqlite3', 'postgres'])

/**
 * Verify that the Lucid query client targets SQLite or PostgreSQL and return its dialect name.
 *
 * @throws `E_AUDIT_UNSUPPORTED_DIALECT` on any other dialect.
 */
export function requireSupportedDialect(client: AuditQueryClient): SupportedDialect {
  const name = client.dialect.name
  if (!SUPPORTED_DIALECTS.has(name)) {
    throw new E_AUDIT_UNSUPPORTED_DIALECT(name)
  }
  // Safe: membership in SUPPORTED_DIALECTS proves the narrow union type.
  return name as SupportedDialect
}

/** Extract a positive string ID from a Lucid `returning('id')` insert result across dialects. */
export function readInsertedId(returned: unknown): string | null {
  if (!Array.isArray(returned) || returned.length === 0) return null
  const first: unknown = returned[0]
  if (typeof first === 'number' || typeof first === 'bigint') return String(first)
  if (typeof first === 'string' && first.length > 0) return first
  if (typeof first === 'object' && first !== null && 'id' in first) {
    const id = Reflect.get(first, 'id')
    if (typeof id === 'number' || typeof id === 'bigint') return String(id)
    if (typeof id === 'string' && id.length > 0) return id
  }
  return null
}

/** Extract affected row count from a Lucid `.delete()` or `rawQuery` result across dialects. */
export function readAffectedRowCount(result: unknown): number {
  if (typeof result === 'number' && Number.isFinite(result)) return result
  if (Array.isArray(result)) {
    if (result.length === 1 && typeof result[0] === 'number' && Number.isFinite(result[0])) {
      return result[0]
    }
    return result.length
  }
  if (typeof result === 'object' && result !== null) {
    if ('rows' in result && Array.isArray(Reflect.get(result, 'rows'))) {
      return (Reflect.get(result, 'rows') as unknown[]).length
    }
    const rowCount = Reflect.get(result, 'rowCount')
    if (typeof rowCount === 'number' && Number.isFinite(rowCount)) return rowCount
  }
  return 0
}

function readNullableString(row: Record<string, unknown>, key: string): string | null {
  const value = row[key]
  if (value === null || value === undefined) return null
  return String(value)
}

function readRequiredString(row: Record<string, unknown>, key: string): string {
  const value = row[key]
  if (value === null || value === undefined) {
    throw new RuntimeException(`audit-log: stored audit row is missing "${key}"`)
  }
  return String(value)
}

function parseStoredMetadata(value: unknown): AuditMetadata {
  if (typeof value === 'string') {
    let parsed: unknown
    try {
      parsed = JSON.parse(value)
    } catch (error) {
      // Surface corrupt stored JSON rather than silently returning an empty object.
      throw new RuntimeException('audit-log: stored audit metadata is not valid JSON', {
        cause: error,
      })
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new RuntimeException('audit-log: stored audit metadata must be a JSON object')
    }
    // Safe: JSON.parse of a validated non-null, non-array value yields a plain JSON object.
    return parsed as AuditMetadata
  }
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    // Safe: PostgreSQL jsonb returns a parsed JSON object; clone via JSON round-trip to isolate callers.
    return JSON.parse(JSON.stringify(value)) as AuditMetadata
  }
  throw new RuntimeException('audit-log: stored audit metadata has an unsupported shape')
}

/** Narrow a raw Lucid database row into a strongly-typed `AuditEventRecord`. */
export function mapDatabaseRowToRecord(raw: unknown): AuditEventRecord {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new RuntimeException('audit-log: stored audit row has an unexpected shape')
  }
  // Safe: verified non-null object returned by Lucid query builder.
  const row = raw as Record<string, unknown>

  const outcome = readRequiredString(row, 'outcome')
  if (!isAuditOutcome(outcome)) {
    throw new RuntimeException(`audit-log: stored audit row has invalid outcome "${outcome}"`)
  }

  const actorKind = readRequiredString(row, 'actor_kind')
  if (!isAuditActorKind(actorKind)) {
    throw new RuntimeException(`audit-log: stored audit row has invalid actor_kind "${actorKind}"`)
  }

  const effectiveId = readNullableString(row, 'effective_actor_id')
  const rawAccess = readNullableString(row, 'masquerade_access')
  let access: AuditMasqueradeAccess | null = null
  if (rawAccess !== null) {
    if (!isAuditMasqueradeAccess(rawAccess)) {
      throw new RuntimeException(
        `audit-log: stored audit row has invalid masquerade_access "${rawAccess}"`
      )
    }
    access = rawAccess
  }

  const scopeType = readNullableString(row, 'scope_type')
  const scopeId = readNullableString(row, 'scope_id')
  const subjectType = readNullableString(row, 'subject_type')
  const subjectId = readNullableString(row, 'subject_id')

  return {
    id: readRequiredString(row, 'id'),
    recordedAt: readStoredTimestamp(row.recorded_at),
    action: readRequiredString(row, 'action'),
    outcome,
    source: readRequiredString(row, 'source'),
    operationId: readNullableString(row, 'operation_id'),
    requestId: readNullableString(row, 'request_id'),
    actor: {
      kind: actorKind,
      id: readNullableString(row, 'actor_id'),
      incarnation: readNullableString(row, 'actor_incarnation'),
    },
    effectiveActor:
      effectiveId !== null
        ? {
            id: effectiveId,
            incarnation: readNullableString(row, 'effective_actor_incarnation'),
            modeId: readNullableString(row, 'masquerade_mode_id'),
            access,
          }
        : null,
    scope: scopeType !== null && scopeId !== null ? { type: scopeType, id: scopeId } : null,
    subject:
      subjectType !== null && subjectId !== null ? { type: subjectType, id: subjectId } : null,
    metadata: parseStoredMetadata(row.metadata),
  }
}
