/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

export { configure } from './configure.ts'
export { AuditLog } from './src/audit_log.ts'
export { AUDIT_EVENTS_TABLE, defineConfig } from './src/define_config.ts'
export * as errors from './src/errors.ts'
export { DEFAULT_REDACTED_KEYS } from './src/redaction.ts'
export { createAuditEventsTableV1 } from './src/schema.ts'
export { stubsRoot } from './stubs/main.ts'
export type {
  AccessControlMembershipChangeLike,
  AccountKitCredentialChangeLike,
  AccountKitLifecycleLike,
  AccountKitSessionsRevokedLike,
  AccountKitUserLike,
  AdapterExtras,
  AdmissionNotificationLike,
  AuditActorInput,
  AuditActorKind,
  AuditActorRecord,
  AuditClock,
  AuditEffectiveActorInput,
  AuditEffectiveActorRecord,
  AuditEventInput,
  AuditEventRecord,
  AuditIterateOptions,
  AuditJsonPrimitive,
  AuditJsonValue,
  AuditListOptions,
  AuditListOrder,
  AuditListPage,
  AuditLogConfigInput,
  AuditLogFakeHandle,
  AuditMasqueradeAccess,
  AuditMetadata,
  AuditOutcome,
  AuditPruneOptions,
  AuditPruneResult,
  AuditQueryClient,
  AuditRecordOptions,
  AuditRecordResult,
  AuditRedactCallback,
  AuditScopeInput,
  AuditScopeRecord,
  AuditSubjectInput,
  AuditSubjectRecord,
  CreateAuditEventsTableOptions,
  MasqueradeAuditFieldsLike,
  PasswordConfirmationEventLike,
  RecordedFakeEvent,
  ResolvedAuditLogConfig,
} from './src/types.ts'
