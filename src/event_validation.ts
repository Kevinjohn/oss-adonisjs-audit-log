/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { E_AUDIT_INVALID_EVENT } from './errors.ts'
import { prepareAuditMetadata } from './redaction.ts'
import { normalizeAuditTimestamp } from './timestamps.ts'
import type {
  AuditActorInput,
  AuditActorKind,
  AuditEventInput,
  AuditMasqueradeAccess,
  AuditMetadata,
  AuditOutcome,
  ResolvedAuditLogConfig,
} from './types.ts'

const ACTION_PATTERN = /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$/
const SOURCE_PATTERN = /^[a-z][a-z0-9_-]{0,63}$/
const TYPE_PATTERN = /^[a-z][a-z0-9_-]{0,63}$/
const OUTCOMES: ReadonlySet<string> = new Set(['succeeded', 'denied', 'failed'])
const ACTOR_KINDS: ReadonlySet<string> = new Set(['user', 'operator', 'system', 'anonymous'])
const MASQUERADE_ACCESS: ReadonlySet<string> = new Set(['view', 'edit'])
const MAX_ACTION_BYTES = 128
const MAX_ID_BYTES = 128

/** Narrow an arbitrary string to a valid `AuditOutcome`. */
export function isAuditOutcome(value: string): value is AuditOutcome {
  return OUTCOMES.has(value)
}

/** Narrow an arbitrary string to a valid `AuditActorKind`. */
export function isAuditActorKind(value: string): value is AuditActorKind {
  return ACTOR_KINDS.has(value)
}

/** Narrow an arbitrary string to a valid `AuditMasqueradeAccess`. */
export function isAuditMasqueradeAccess(value: string): value is AuditMasqueradeAccess {
  return MASQUERADE_ACCESS.has(value)
}

/** Fully validated, redacted row payload ready for insertion into SQLite or PostgreSQL. */
export interface PreparedAuditRow {
  /** Canonical UTC ISO-8601 timestamp. */
  recorded_at: string
  /** Dotted event name. */
  action: string
  /** Outcome classification. */
  outcome: AuditOutcome
  /** Producer namespace. */
  source: string
  /** Producer operation identifier, or `null`. */
  operation_id: string | null
  /** HTTP or job request identifier, or `null`. */
  request_id: string | null
  /** Actor kind. */
  actor_kind: AuditActorKind
  /** Opaque actor identifier, or `null`. */
  actor_id: string | null
  /** Actor incarnation, or `null`. */
  actor_incarnation: string | null
  /** Effective actor identifier during masquerade, or `null`. */
  effective_actor_id: string | null
  /** Effective actor incarnation during masquerade, or `null`. */
  effective_actor_incarnation: string | null
  /** Masquerade mode identifier, or `null`. */
  masquerade_mode_id: string | null
  /** Masquerade access mode, or `null`. */
  masquerade_access: AuditMasqueradeAccess | null
  /** Scope type, or `null`. */
  scope_type: string | null
  /** Opaque scope identifier, or `null`. */
  scope_id: string | null
  /** Target subject type, or `null`. */
  subject_type: string | null
  /** Opaque target subject identifier, or `null`. */
  subject_id: string | null
  /** Pre-serialized UTF-8 JSON metadata string. */
  metadata_json: string
  /** Redacted plain metadata object (used for fakes and in-memory inspection). */
  metadata_object: AuditMetadata
}

function hasControlCharacter(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0)
    if (code !== undefined && (code <= 0x1f || code === 0x7f)) return true
  }
  return false
}

function normalizeOpaqueId(
  value: string | number | null | undefined,
  label: string
): string | null {
  if (value === undefined || value === null) return null
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) {
      throw new E_AUDIT_INVALID_EVENT(`${label} must be a safe integer or non-empty string`)
    }
    return String(value)
  }
  if (typeof value !== 'string') {
    throw new E_AUDIT_INVALID_EVENT(`${label} must be a string or integer`)
  }
  const trimmed = value.trim()
  if (trimmed === '' || Buffer.byteLength(trimmed, 'utf8') > MAX_ID_BYTES) {
    throw new E_AUDIT_INVALID_EVENT(
      `${label} must be a non-empty string up to ${MAX_ID_BYTES} UTF-8 bytes`
    )
  }
  if (hasControlCharacter(trimmed)) {
    throw new E_AUDIT_INVALID_EVENT(`${label} must not contain control characters`)
  }
  return trimmed
}

function requireOpaqueId(value: string | number | null | undefined, label: string): string {
  const normalized = normalizeOpaqueId(value, label)
  if (normalized === null) {
    throw new E_AUDIT_INVALID_EVENT(`${label} is required`)
  }
  return normalized
}

function requireTypeName(value: unknown, label: string): string {
  if (typeof value !== 'string' || !TYPE_PATTERN.test(value)) {
    throw new E_AUDIT_INVALID_EVENT(`${label} must match /^[a-z][a-z0-9_-]{0,63}$/`)
  }
  return value
}

/** Validate an `AuditActorInput` eagerly (used both during event preparation and before pruning). */
export function validateAuditActor(actor: AuditActorInput): {
  kind: AuditActorKind
  id: string | null
  incarnation: string | null
} {
  if (typeof actor !== 'object' || actor === null || Array.isArray(actor)) {
    throw new E_AUDIT_INVALID_EVENT('Audit event actor is required')
  }
  if (typeof actor.kind !== 'string' || !isAuditActorKind(actor.kind)) {
    throw new E_AUDIT_INVALID_EVENT(
      'Audit event actor.kind must be "user", "operator", "system", or "anonymous"'
    )
  }
  const id = normalizeOpaqueId(actor.id, 'actor.id')
  if (actor.kind === 'user' && id === null) {
    throw new E_AUDIT_INVALID_EVENT('actor.id is required when actor.kind is "user"')
  }
  const incarnation = normalizeOpaqueId(actor.incarnation, 'actor.incarnation')
  return { kind: actor.kind, id, incarnation }
}

/**
 * Synchronously validate, normalize, and redact an `AuditEventInput` before any SQL runs so
 * invalid inputs never abort a PostgreSQL transaction.
 */
export function prepareAuditEvent(
  input: AuditEventInput,
  config: ResolvedAuditLogConfig
): PreparedAuditRow {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new E_AUDIT_INVALID_EVENT('Audit event input must be an object')
  }

  if (
    typeof input.action !== 'string' ||
    Buffer.byteLength(input.action, 'utf8') > MAX_ACTION_BYTES ||
    !ACTION_PATTERN.test(input.action)
  ) {
    throw new E_AUDIT_INVALID_EVENT(
      'Audit event action must be a dotted lowercase identifier (for example "account.password.changed")'
    )
  }

  if (typeof input.outcome !== 'string' || !isAuditOutcome(input.outcome)) {
    throw new E_AUDIT_INVALID_EVENT(
      'Audit event outcome must be "succeeded", "denied", or "failed"'
    )
  }

  if (typeof input.source !== 'string' || !SOURCE_PATTERN.test(input.source)) {
    throw new E_AUDIT_INVALID_EVENT('Audit event source must match /^[a-z][a-z0-9_-]{0,63}$/')
  }

  const actor = validateAuditActor(input.actor)

  let effectiveActorId: string | null = null
  let effectiveActorIncarnation: string | null = null
  let masqueradeModeId: string | null = null
  let masqueradeAccess: AuditMasqueradeAccess | null = null
  if (input.effectiveActor !== undefined && input.effectiveActor !== null) {
    effectiveActorId = requireOpaqueId(input.effectiveActor.id, 'effectiveActor.id')
    effectiveActorIncarnation = normalizeOpaqueId(
      input.effectiveActor.incarnation,
      'effectiveActor.incarnation'
    )
    masqueradeModeId = normalizeOpaqueId(input.effectiveActor.modeId, 'effectiveActor.modeId')
    if (input.effectiveActor.access !== undefined && input.effectiveActor.access !== null) {
      if (
        typeof input.effectiveActor.access !== 'string' ||
        !isAuditMasqueradeAccess(input.effectiveActor.access)
      ) {
        throw new E_AUDIT_INVALID_EVENT('effectiveActor.access must be "view" or "edit"')
      }
      masqueradeAccess = input.effectiveActor.access
    }
  }

  let scopeType: string | null = null
  let scopeId: string | null = null
  if (input.scope !== undefined && input.scope !== null) {
    scopeType = requireTypeName(input.scope.type, 'scope.type')
    scopeId = requireOpaqueId(input.scope.id, 'scope.id')
  }

  let subjectType: string | null = null
  let subjectId: string | null = null
  if (input.subject !== undefined && input.subject !== null) {
    subjectType = requireTypeName(input.subject.type, 'subject.type')
    subjectId = requireOpaqueId(input.subject.id, 'subject.id')
  }

  const operationId = normalizeOpaqueId(input.operationId, 'operationId')
  const requestId = normalizeOpaqueId(input.requestId, 'requestId')
  const recordedAt = normalizeAuditTimestamp(input.recordedAt ?? config.clock(), 'recordedAt')

  const metadata = prepareAuditMetadata(input.metadata, {
    redactKeys: config.redactKeys,
    redact: config.redact,
    maxDepth: config.maxMetadataDepth,
    maxBytes: config.maxMetadataBytes,
  })

  return {
    recorded_at: recordedAt,
    action: input.action,
    outcome: input.outcome,
    source: input.source,
    operation_id: operationId,
    request_id: requestId,
    actor_kind: actor.kind,
    actor_id: actor.id,
    actor_incarnation: actor.incarnation,
    effective_actor_id: effectiveActorId,
    effective_actor_incarnation: effectiveActorIncarnation,
    masquerade_mode_id: masqueradeModeId,
    masquerade_access: masqueradeAccess,
    scope_type: scopeType,
    scope_id: scopeId,
    subject_type: subjectType,
    subject_id: subjectId,
    metadata_json: metadata.json,
    metadata_object: metadata.value,
  }
}
