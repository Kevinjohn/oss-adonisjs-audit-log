/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import type { QueryClientContract, TransactionClientContract } from '@adonisjs/lucid/types/database'
import type { DateTime } from 'luxon'

/** The outcome classification recorded for an audit event. */
export type AuditOutcome = 'succeeded' | 'denied' | 'failed'

/** The kind of actor responsible for an audit event. */
export type AuditActorKind = 'user' | 'operator' | 'system' | 'anonymous'

/** The masquerade access level active when an audit event was recorded. */
export type AuditMasqueradeAccess = 'view' | 'edit'

/** A plain JSON primitive allowed inside audit metadata. */
export type AuditJsonPrimitive = string | number | boolean | null

/** A plain JSON value allowed inside audit metadata. */
export type AuditJsonValue =
  AuditJsonPrimitive | AuditJsonValue[] | { [key: string]: AuditJsonValue }

/** A plain JSON object attached as metadata to an audit event. */
export type AuditMetadata = Record<string, AuditJsonValue>

/** The actor who performed an audited action. */
export interface AuditActorInput {
  /** What kind of actor initiated the action. */
  kind: AuditActorKind
  /** Opaque actor identifier (string or integer, stored as text). Absent for anonymous/system. */
  id?: string | number | null
  /** Optional session or credential incarnation from Masquerade or the host. */
  incarnation?: string | null
}

/** Normalized actor stored on a persisted audit event record. */
export interface AuditActorRecord {
  /** What kind of actor initiated the action. */
  kind: AuditActorKind
  /** Opaque actor identifier, or `null` when absent. */
  id: string | null
  /** Session or credential incarnation, or `null` when absent. */
  incarnation: string | null
}

/** The effective account and masquerade context active during an audited action. */
export interface AuditEffectiveActorInput {
  /** Opaque identifier of the account being acted as. */
  id: string | number
  /** Optional incarnation of the effective account. */
  incarnation?: string | null
  /** Active masquerade mode identifier, if present. */
  modeId?: string | number | null
  /** Active masquerade access level (`view` or `edit`). */
  access?: AuditMasqueradeAccess | null
}

/** Normalized effective actor stored on a persisted audit event record. */
export interface AuditEffectiveActorRecord {
  /** Opaque identifier of the account being acted as. */
  id: string
  /** Incarnation of the effective account, or `null` when absent. */
  incarnation: string | null
  /** Active masquerade mode identifier, or `null` when absent. */
  modeId: string | null
  /** Active masquerade access level, or `null` when absent. */
  access: AuditMasqueradeAccess | null
}

/** A tenant or workspace scope associated with an audit event. */
export interface AuditScopeInput {
  /** Scope kind such as `team` or `organization`. */
  type: string
  /** Opaque scope identifier. */
  id: string | number
}

/** Normalized scope stored on a persisted audit event record. */
export interface AuditScopeRecord {
  /** Scope kind such as `team` or `organization`. */
  type: string
  /** Opaque scope identifier. */
  id: string
}

/** The target resource affected by an audit event. */
export interface AuditSubjectInput {
  /** Resource kind such as `user`, `membership`, `invitation`, or `note`. */
  type: string
  /** Opaque resource identifier. */
  id: string | number
}

/** Normalized target resource stored on a persisted audit event record. */
export interface AuditSubjectRecord {
  /** Resource kind. */
  type: string
  /** Opaque resource identifier. */
  id: string
}

/** Input accepted by `AuditLog.record` and `AuditLog.recordMany`. */
export interface AuditEventInput {
  /** Dotted event name such as `account.password.changed` or `membership.role.changed`. */
  action: string
  /** Outcome classification for the event. */
  outcome: AuditOutcome
  /** Producer namespace such as `account-kit`, `access-control`, or `app`. */
  source: string
  /** Actor who initiated the action. */
  actor: AuditActorInput
  /** Effective account context when an operator acts as another account. */
  effectiveActor?: AuditEffectiveActorInput | null
  /** Tenant or workspace scope, if applicable. */
  scope?: AuditScopeInput | null
  /** Target resource affected by the action, if applicable. */
  subject?: AuditSubjectInput | null
  /** Optional producer operation identifier for idempotent recording on transaction retries. */
  operationId?: string | null
  /** Optional HTTP request or background job identifier. */
  requestId?: string | null
  /** Optional event timestamp; defaults to the configured clock's current UTC instant. */
  recordedAt?: DateTime | Date | string
  /** Optional structured metadata object, validated and redacted before persistence. */
  metadata?: Record<string, unknown>
}

/** A persisted row returned by `AuditLog.list`. */
export interface AuditEventRecord {
  /** Monotonic row identifier normalized to a string across SQLite and PostgreSQL. */
  id: string
  /** UTC ISO-8601 timestamp (`YYYY-MM-DDTHH:mm:ss.sssZ`). */
  recordedAt: string
  /** Dotted event name. */
  action: string
  /** Outcome classification. */
  outcome: AuditOutcome
  /** Producer namespace. */
  source: string
  /** Optional producer operation identifier, or `null`. */
  operationId: string | null
  /** Optional request identifier, or `null`. */
  requestId: string | null
  /** Actor who initiated the action. */
  actor: AuditActorRecord
  /** Effective account context when masquerading, or `null`. */
  effectiveActor: AuditEffectiveActorRecord | null
  /** Tenant or workspace scope, or `null`. */
  scope: AuditScopeRecord | null
  /** Target resource, or `null`. */
  subject: AuditSubjectRecord | null
  /** Redacted, validated metadata object. */
  metadata: AuditMetadata
}

/** Database client accepted by transactional and non-transactional audit operations. */
export type AuditQueryClient = QueryClientContract | TransactionClientContract

/** Options for `AuditLog.record` and `AuditLog.recordMany`. */
export interface AuditRecordOptions {
  /** Optional Lucid transaction or query client to participate in an active transaction. */
  client?: AuditQueryClient
}

/** Outcome of recording a single audit event. */
export type AuditRecordResult =
  | {
      /** A new row was inserted. */
      kind: 'recorded'
      /** Identifier of the inserted row. */
      id: string
    }
  | {
      /** An existing row with the same `(source, operationId, action)` already existed. */
      kind: 'duplicate'
      /** No new row identifier was created. */
      id: null
    }

/** Chronological sort order for `AuditLog.list` and `AuditLog.iterate`. */
export type AuditListOrder = 'asc' | 'desc'

/** Filter and pagination options for `AuditLog.list`. */
export interface AuditListOptions {
  /** Optional Lucid query client or transaction to read from. */
  client?: AuditQueryClient
  /** Filter by tenant/workspace scope. */
  scope?: AuditScopeInput
  /** Filter by actor kind. */
  actorKind?: AuditActorKind
  /** Filter by actor identifier. */
  actorId?: string | number
  /** Filter by effective actor identifier (masquerade target). */
  effectiveActorId?: string | number
  /** Filter by target resource. */
  subject?: AuditSubjectInput
  /** Filter by exact action name. */
  action?: string
  /** Filter by dotted action prefix (e.g. `account.` or `membership.`). */
  actionPrefix?: string
  /** Filter by producer namespace. */
  source?: string
  /** Filter by outcome classification. */
  outcome?: AuditOutcome
  /** Filter by request identifier. */
  requestId?: string
  /** Filter by operation identifier. */
  operationId?: string
  /** Inclusive lower bound on `recordedAt`. */
  from?: DateTime | Date | string
  /** Inclusive upper bound on `recordedAt`. */
  to?: DateTime | Date | string
  /** Sort direction on `(recordedAt, id)` (`'desc'` newest-first default, or `'asc'` oldest-first). */
  order?: AuditListOrder
  /** Number of rows to return (1 to 100, default 25). */
  limit?: number
  /** Opaque cursor returned by a previous `list()` call with the same `order`. */
  cursor?: string | null
}

/** A cursor-paginated slice of audit events. */
export interface AuditListPage {
  /** Audit events ordered deterministically by `(recordedAt, id)` according to `order`. */
  items: AuditEventRecord[]
  /** Cursor for the next page, or `null` when no more rows exist. */
  nextCursor: string | null
  /** Whether additional rows exist after this page. */
  hasMore: boolean
}

/** Filter and batching options for streaming audit events via `AuditLog.iterate`. */
export interface AuditIterateOptions extends Omit<AuditListOptions, 'limit' | 'cursor'> {
  /** Number of rows fetched per keyset page (1 to 100, default 100). */
  batchSize?: number
  /** Optional maximum total number of events to yield across all pages. */
  limit?: number
}

/** Options for batched retention pruning via `AuditLog.prune`. */
export interface AuditPruneOptions {
  /** Delete rows with `recordedAt` strictly earlier than this instant. */
  before?: DateTime | Date | string
  /** Alternative to `before`: delete rows older than this many days from now. */
  olderThanDays?: number
  /** Maximum rows deleted per batch (1 to 10,000, default 1,000). */
  batchSize?: number
  /** Maximum batches to execute in one invocation (1 to 1,000, default 100). */
  maxBatches?: number
  /** Whether to record an `audit_log.pruned` summary receipt after deleting rows (default `true`). */
  recordReceipt?: boolean
  /** Optional actor recorded on the prune receipt (defaults to `{ kind: 'system' }`). */
  actor?: AuditActorInput
  /** Optional Lucid query client. */
  client?: AuditQueryClient
}

/** Summary returned by `AuditLog.prune`. */
export interface AuditPruneResult {
  /** Total rows deleted across all batches. */
  deletedCount: number
  /** Number of delete batches executed. */
  batches: number
  /** Whether additional eligible rows may remain because `maxBatches` was reached. */
  reachedBatchLimit: boolean
  /** UTC ISO-8601 cutoff timestamp used for pruning. */
  cutoff: string
  /** Identifier of the `audit_log.pruned` receipt row, or `null` when none was written. */
  receiptId: string | null
}

/** Custom metadata redaction callback supplied via `defineConfig`. */
export type AuditRedactCallback = (metadata: AuditMetadata) => AuditMetadata

/** Clock function used to obtain the current UTC instant. */
export type AuditClock = () => DateTime

/** User-supplied configuration passed to `defineConfig`. */
export interface AuditLogConfigInput {
  /** Lucid database connection name; defaults to the application's default Lucid connection. */
  connection?: string
  /** Database table name; defaults to `audit_events`. */
  tableName?: string
  /** Additional metadata key names (case-insensitive substring match) to scrub to `[REDACTED]`. */
  redactKeys?: string[]
  /** Optional custom metadata redaction transform executed after built-in scrubbing. */
  redact?: AuditRedactCallback
  /** Maximum nesting depth allowed in `metadata` (1 to 10, default 5). */
  maxMetadataDepth?: number
  /** Maximum UTF-8 byte size allowed for serialized `metadata` (256 to 65,536, default 16,384). */
  maxMetadataBytes?: number
  /** Default retention window in days used by `audit-log:prune` when no flag is supplied (default 90). */
  defaultRetentionDays?: number
  /** Optional clock override for deterministic timestamps in tests. */
  clock?: AuditClock
}

/** Validated configuration produced by `defineConfig`. */
export interface ResolvedAuditLogConfig {
  /** Brand tag distinguishing validated configs from plain objects. */
  readonly brand: 'audit_log_config'
  /** Optional Lucid connection name. */
  readonly connection: string | undefined
  /** Validated SQL table name. */
  readonly tableName: string
  /** Normalized lower-case extra redaction key substrings. */
  readonly redactKeys: readonly string[]
  /** Optional custom redaction callback. */
  readonly redact: AuditRedactCallback | undefined
  /** Maximum metadata nesting depth. */
  readonly maxMetadataDepth: number
  /** Maximum UTF-8 byte size of serialized metadata. */
  readonly maxMetadataBytes: number
  /** Default retention window in days. */
  readonly defaultRetentionDays: number
  /** Clock provider returning UTC `DateTime`. */
  readonly clock: AuditClock
}

/** Structural shape matching `@kevinjohn/adonisjs-account-kit`'s `AccountUser`. */
export interface AccountKitUserLike {
  /** Account identifier. */
  readonly id: string | number
}

/** Structural shape matching `@kevinjohn/adonisjs-account-kit`'s `CredentialChangeContext`. */
export interface AccountKitCredentialChangeLike {
  /** Credential operation that occurred. */
  readonly operation: string
  /** Unique operation identifier. */
  readonly operationId: string
  /** Account whose credentials changed. */
  readonly userId: string | number
}

/** Structural shape matching `@kevinjohn/adonisjs-account-kit`'s `SessionsRevokedContext`. */
export interface AccountKitSessionsRevokedLike {
  /** Unique operation identifier shared with the `sessions.revoked` notification. */
  readonly operationId: string
  /** Account whose sign-ins were revoked. */
  readonly userId: string | number
  /** Identifiers of the sign-in rows deleted by this revocation. */
  readonly signInIds: readonly (string | number)[]
}

/** Structural shape matching `@kevinjohn/adonisjs-account-kit`'s `LifecycleNotification`. */
export type AccountKitLifecycleLike =
  | {
      /** Lifecycle event type. */
      readonly type: string
      /** Affected user identifier. */
      readonly userId: string | number
      /** Unique operation identifier. */
      readonly operationId: string
      /** Present when an operator command started the operation. */
      readonly source?: 'operator'
      /** Optional count for session revocations. */
      readonly count?: number
      /** Optional invitation identifier for invitation acceptance. */
      readonly invitationId?: string | number
    }
  | {
      /** Invitation lifecycle event type. */
      readonly type: string
      /** Invitation identifier. */
      readonly invitationId: string | number
      /** Unique operation identifier. */
      readonly operationId: string
      /** Present when an operator command started the operation. */
      readonly source?: 'operator'
    }

/** Structural shape matching `@kevinjohn/adonisjs-access-control`'s `MembershipChange`. */
export type AccessControlMembershipChangeLike =
  | {
      readonly type: 'membership.added'
      readonly scopeId: string | number
      readonly userId: string | number
      readonly actorId: string | number
      readonly role: string
    }
  | {
      readonly type: 'membership.first_member'
      readonly scopeId: string | number
      readonly userId: string | number
      readonly role: string
    }
  | {
      readonly type: 'membership.invitation_accepted'
      readonly scopeId: string | number
      readonly userId: string | number
      readonly role: string
      readonly invitationId: string | number
    }
  | {
      readonly type: 'membership.role_changed'
      readonly scopeId: string | number
      readonly userId: string | number
      readonly actorId: string | number
      readonly from: string
      readonly to: string
    }
  | {
      readonly type: 'membership.status_changed'
      readonly scopeId: string | number
      readonly userId: string | number
      readonly actorId: string | number
      readonly from: string
      readonly to: string
    }
  | {
      readonly type: 'membership.removed'
      readonly scopeId: string | number
      readonly userId: string | number
      readonly actorId: string | number | null
      readonly role: string
      readonly reason: string
    }
  | {
      readonly type: 'membership.left'
      readonly scopeId: string | number
      readonly userId: string | number
      readonly role: string
    }
  | {
      readonly type: 'membership.granted'
      readonly scopeId: string | number
      readonly userId: string | number
      readonly role: string
    }
  | {
      readonly type: 'membership.ownership_transferred'
      readonly scopeId: string | number
      readonly fromUserId: string | number
      readonly toUserId: string | number
      readonly demotedTo: string
    }

/** Structural shape matching `@kevinjohn/adonisjs-masquerade`'s `MasqueradeAuditFields`. */
export interface MasqueradeAuditFieldsLike {
  /** Actual authenticated actor identifier. */
  readonly actorId: string | number
  /** Actual actor incarnation. */
  readonly actorIncarnation: string | null
  /** Effective account identifier. */
  readonly effectiveId: string | number
  /** Effective account incarnation. */
  readonly effectiveIncarnation: string | null
  /** Whether an impersonation mode is currently active. */
  readonly isMasquerading: boolean
  /** Active mode identifier, or `null` when not masquerading. */
  readonly modeId: string | number | null
  /** Active access level, or `null` when not masquerading. */
  readonly access: AuditMasqueradeAccess | null
}

/** Structural shape matching `@kevinjohn/adonisjs-account-admission`'s `AdmissionNotification`. */
export type AdmissionNotificationLike =
  | {
      /** Admission request notification type. */
      readonly type: 'admission.requested'
      /** Account identifier requesting admission. */
      readonly userId: string | number
      /** Unique operation identifier. */
      readonly operationId: string
    }
  | {
      /** Admission decision notification type. */
      readonly type: 'admission.approved' | 'admission.rejected' | 'admission.revoked'
      /** Affected account identifier. */
      readonly userId: string | number
      /** Stored approver identifier, or `null` when an operator command decided. */
      readonly actorId: string | number | null
      /** ISO-8601 timestamp when the decision was recorded. */
      readonly decidedAt: string
      /** Unique operation identifier. */
      readonly operationId: string
      /** Present when an operator command made the decision. */
      readonly source?: 'operator'
    }
  | {
      /** Operator-granted admission invitation evidence notification type. */
      readonly type: 'admission.invitation_granted'
      /** Account identifier granted invitation evidence. */
      readonly userId: string | number
      /** Unique operation identifier. */
      readonly operationId: string
      /** Always `'operator'` when granted by an operator command. */
      readonly source: 'operator'
    }

/** Input for mapping an `@kevinjohn/adonisjs-confirm-action-with-password` outcome into an audit event. */
export interface PasswordConfirmationEventLike {
  /** Confirmation lifecycle step (`issued`, `spent`, `denied`, `expired`). */
  readonly step: 'issued' | 'spent' | 'denied' | 'expired'
  /** Actor identifier. */
  readonly userId: string | number
  /** Stable operation name from `ConfirmationRequest.operation` (never a raw proof token). */
  readonly operation?: string | null
  /** Optional resource key from `ConfirmationRequest.scope`. */
  readonly scope?: string | null
  /** Optional request identifier. */
  readonly requestId?: string | null
  /** Optional operation identifier. */
  readonly operationId?: string | null
}

/** Optional extra envelope fields accepted by suite adapter mappers. */
export interface AdapterExtras {
  /** Optional scope type override (defaults to `'team'` for Access Control). */
  scopeType?: string
  /** Optional actor override when the source event does not carry one. */
  actor?: AuditActorInput
  /** Optional masquerade audit fields to layer onto the event. */
  masquerade?: MasqueradeAuditFieldsLike
  /** Optional HTTP request identifier. */
  requestId?: string | null
  /** Optional additional metadata merged before redaction. */
  metadata?: Record<string, unknown>
}

/** Recorded call captured by an active `AuditLogFakeHandle`. */
export interface RecordedFakeEvent {
  /** The normalized, redacted event input that would have been persisted. */
  event: AuditEventRecord
  /** Whether the caller passed an explicit Lucid query/transaction client. */
  transactional: boolean
}

/** Options accepted by `createAuditEventsTableV1`. */
export interface CreateAuditEventsTableOptions {
  /** Table name to create; defaults to `audit_events`. */
  tableName?: string
  /** Optional database dialect hint (`postgres` uses `text collate "C"` on `recorded_at` and `action`). */
  dialect?: string
}

/** Disposable test fake scope returned by `AuditLogFakes.install`. */
export interface AuditLogFakeHandle {
  /** Captured audit records in insertion order. */
  readonly events: readonly RecordedFakeEvent[]
  /**
   * Return captured events, optionally filtered by exact action name or dotted prefix
   * (ending in `.`).
   *
   * @example
   * ```ts
   * const membershipEvents = fake.recorded('membership.')
   * ```
   */
  recorded(action?: string): readonly RecordedFakeEvent[]
  /**
   * Assert that at least one captured event matches `action` (exact name or `.` prefix) and
   * optional `predicate`, returning the first match.
   *
   * @throws `AssertionError` when no captured event matches.
   *
   * @example
   * ```ts
   * const match = fake.assertRecorded('account.password.changed', (entry) => entry.transactional)
   * ```
   */
  assertRecorded(
    action: string,
    predicate?: (entry: RecordedFakeEvent) => boolean
  ): RecordedFakeEvent
  /**
   * Assert that no captured event matches `action` (exact name or `.` prefix) and optional
   * `predicate`.
   *
   * @throws `AssertionError` when a matching event was captured.
   *
   * @example
   * ```ts
   * fake.assertNotRecorded('membership.removed')
   * ```
   */
  assertNotRecorded(action: string, predicate?: (entry: RecordedFakeEvent) => boolean): void
  /**
   * Clear all captured events without restoring the real store.
   *
   * @example
   * ```ts
   * fake.clear()
   * ```
   */
  clear(): void
  /**
   * Restore normal database persistence.
   *
   * @example
   * ```ts
   * fake.restore()
   * ```
   */
  restore(): void
  /** Support `using fake = ...` automatic disposal. */
  [Symbol.dispose](): void
}
