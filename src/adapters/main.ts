/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import type {
  AccessControlMembershipChangeLike,
  AccountKitCredentialChangeLike,
  AccountKitLifecycleLike,
  AccountKitSessionsRevokedLike,
  AccountKitUserLike,
  AdapterExtras,
  AdmissionNotificationLike,
  AuditActorInput,
  AuditEventInput,
  MasqueradeAuditFieldsLike,
  PasswordConfirmationEventLike,
} from '../types.ts'

function normalizeSegment(raw: string): string {
  const parts = raw
    .trim()
    .toLowerCase()
    .split('.')
    .map((part) => part.replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, ''))
    .filter((part) => part.length > 0)
    .map((part) => (/^[a-z]/.test(part) ? part : `n_${part}`))

  return parts.length > 0 ? parts.join('.') : 'unknown'
}

function mergeMetadata(
  base: Record<string, unknown>,
  extra?: Record<string, unknown>
): Record<string, unknown> {
  if (!extra) return base
  return { ...base, ...extra }
}

/**
 * Layer `masqueradeAudit.fields(ctx)` identity and impersonation fields onto any `AuditEventInput`.
 *
 * When `fields.isMasquerading` is `true`, `actor` records the actual authenticated operator and
 * `effectiveActor` records the impersonated account, mode identifier, and access level (`view` or
 * `edit`).
 *
 * @example
 * ```ts
 * import { withMasqueradeContext } from '@kevinjohn/adonisjs-audit-log/adapters'
 * import { masqueradeAudit } from '@kevinjohn/adonisjs-masquerade/http'
 *
 * const fields = await masqueradeAudit.fields(ctx)
 * const event = withMasqueradeContext(baseEvent, fields)
 * ```
 */
export function withMasqueradeContext(
  event: AuditEventInput,
  fields: MasqueradeAuditFieldsLike
): AuditEventInput {
  const actor: AuditActorInput = {
    kind: event.actor.kind === 'operator' ? 'operator' : 'user',
    id: fields.actorId,
    incarnation: fields.actorIncarnation,
  }
  if (!fields.isMasquerading) {
    return {
      ...event,
      actor,
      effectiveActor: null,
    }
  }
  return {
    ...event,
    actor,
    effectiveActor: {
      id: fields.effectiveId,
      incarnation: fields.effectiveIncarnation,
      modeId: fields.modeId,
      access: fields.access,
    },
  }
}

function applyExtras(event: AuditEventInput, extras?: AdapterExtras): AuditEventInput {
  let enriched: AuditEventInput = {
    ...event,
    requestId: extras?.requestId ?? event.requestId,
    metadata: mergeMetadata(event.metadata ?? {}, extras?.metadata),
  }
  if (extras?.actor) {
    enriched = { ...enriched, actor: extras.actor }
  }
  if (extras?.masquerade) {
    enriched = withMasqueradeContext(enriched, extras.masquerade)
  }
  return enriched
}

/**
 * Map an `@kevinjohn/adonisjs-account-kit` `onCredentialsChangedTransaction` callback into an
 * idempotent `AuditEventInput` ready for `auditLog.record(event, { client: trx })`.
 *
 * @example
 * ```ts
 * import { fromAccountKitCredentialChange } from '@kevinjohn/adonisjs-audit-log/adapters'
 *
 * onCredentialsChangedTransaction: async (user, context, trx) => {
 *   await auditLog.record(fromAccountKitCredentialChange(user, context), { client: trx })
 * }
 * ```
 */
export function fromAccountKitCredentialChange(
  user: AccountKitUserLike,
  context: AccountKitCredentialChangeLike,
  extras?: AdapterExtras
): AuditEventInput {
  const segment = normalizeSegment(context.operation)
  return applyExtras(
    {
      action: `account.credentials.${segment}`,
      outcome: 'succeeded',
      source: 'account-kit',
      operationId: context.operationId,
      actor: { kind: 'user', id: user.id },
      subject: { type: 'user', id: context.userId },
      metadata: { operation: context.operation },
    },
    extras
  )
}

/**
 * Map an `@kevinjohn/adonisjs-account-kit` `onSessionsRevokedTransaction` callback into an
 * idempotent `AuditEventInput` ready for `auditLog.record(event, { client: trx })`.
 *
 * Shares the `(source: 'account-kit', operationId, action: 'account.sessions.revoked')` key with
 * `fromAccountKitLifecycle`, so hooking both callbacks deduplicates automatically.
 *
 * @example
 * ```ts
 * import { fromAccountKitSessionsRevoked } from '@kevinjohn/adonisjs-audit-log/adapters'
 *
 * onSessionsRevokedTransaction: async (user, context, trx) => {
 *   await auditLog.record(fromAccountKitSessionsRevoked(user, context), { client: trx })
 * }
 * ```
 */
export function fromAccountKitSessionsRevoked(
  user: AccountKitUserLike,
  context: AccountKitSessionsRevokedLike,
  extras?: AdapterExtras
): AuditEventInput {
  return applyExtras(
    {
      action: 'account.sessions.revoked',
      outcome: 'succeeded',
      source: 'account-kit',
      operationId: context.operationId,
      actor: { kind: 'user', id: user.id },
      subject: { type: 'user', id: context.userId },
      metadata: { count: context.signInIds.length },
    },
    extras
  )
}

/**
 * Map an `@kevinjohn/adonisjs-account-kit` post-commit `LifecycleNotification` into an
 * `AuditEventInput`.
 *
 * @example
 * ```ts
 * import { fromAccountKitLifecycle } from '@kevinjohn/adonisjs-audit-log/adapters'
 *
 * onLifecycleNotification: async (event) => {
 *   await auditLog.record(fromAccountKitLifecycle(event))
 * }
 * ```
 */
export function fromAccountKitLifecycle(
  event: AccountKitLifecycleLike,
  extras?: AdapterExtras
): AuditEventInput {
  const segment = normalizeSegment(event.type)
  const action = segment.startsWith('account.') ? segment : `account.${segment}`
  const isOperator = event.source === 'operator'
  const userId = 'userId' in event ? event.userId : undefined
  const invitationId = 'invitationId' in event ? event.invitationId : undefined

  const actor: AuditActorInput = isOperator
    ? { kind: 'operator' }
    : userId !== undefined
      ? { kind: 'user', id: userId }
      : { kind: 'system' }

  const subject =
    userId !== undefined
      ? { type: 'user', id: userId }
      : invitationId !== undefined
        ? { type: 'invitation', id: invitationId }
        : null

  const metadata: Record<string, unknown> = {}
  if ('count' in event && event.count !== undefined) metadata.count = event.count
  if (invitationId !== undefined) metadata.invitationId = String(invitationId)
  if (isOperator) metadata.initiatedBy = 'operator'

  return applyExtras(
    {
      action,
      outcome: 'succeeded',
      source: 'account-kit',
      operationId: event.operationId,
      actor,
      subject,
      metadata,
    },
    extras
  )
}

/**
 * Map an `@kevinjohn/adonisjs-access-control` `onMembershipChanged(change, trx)` payload into an
 * `AuditEventInput`.
 *
 * @example
 * ```ts
 * import { fromAccessControlChange } from '@kevinjohn/adonisjs-audit-log/adapters'
 *
 * onMembershipChanged: async (change, trx) => {
 *   await auditLog.record(fromAccessControlChange(change), { client: trx })
 * }
 * ```
 */
export function fromAccessControlChange(
  change: AccessControlMembershipChangeLike,
  extras?: AdapterExtras
): AuditEventInput {
  let actor: AuditActorInput
  let subjectId: string | number
  const metadata: Record<string, unknown> = {}

  switch (change.type) {
    case 'membership.added':
      actor = { kind: 'user', id: change.actorId }
      subjectId = change.userId
      metadata.role = change.role
      break
    case 'membership.first_member':
    case 'membership.granted':
      actor = { kind: 'system' }
      subjectId = change.userId
      metadata.role = change.role
      break
    case 'membership.invitation_accepted':
      actor = { kind: 'user', id: change.userId }
      subjectId = change.userId
      metadata.role = change.role
      metadata.invitationId = String(change.invitationId)
      break
    case 'membership.role_changed':
    case 'membership.status_changed':
      actor = { kind: 'user', id: change.actorId }
      subjectId = change.userId
      metadata.from = change.from
      metadata.to = change.to
      break
    case 'membership.removed':
      actor = change.actorId !== null ? { kind: 'user', id: change.actorId } : { kind: 'system' }
      subjectId = change.userId
      metadata.role = change.role
      metadata.reason = change.reason
      break
    case 'membership.left':
      actor = { kind: 'user', id: change.userId }
      subjectId = change.userId
      metadata.role = change.role
      break
    case 'membership.ownership_transferred':
      actor = { kind: 'user', id: change.fromUserId }
      subjectId = change.toUserId
      metadata.fromUserId = String(change.fromUserId)
      metadata.toUserId = String(change.toUserId)
      metadata.demotedTo = change.demotedTo
      break
  }

  return applyExtras(
    {
      action: change.type,
      outcome: 'succeeded',
      source: 'access-control',
      actor,
      scope: { type: extras?.scopeType ?? 'team', id: change.scopeId },
      subject: { type: 'user', id: subjectId },
      metadata,
    },
    extras
  )
}

/**
 * Map an `@kevinjohn/adonisjs-account-admission` post-commit `AdmissionNotification` passed to
 * `onEvent` into an `AuditEventInput`.
 *
 * @example
 * ```ts
 * import { fromAdmissionNotification } from '@kevinjohn/adonisjs-audit-log/adapters'
 *
 * onEvent: async (event) => {
 *   await auditLog.record(fromAdmissionNotification(event))
 * }
 * ```
 */
export function fromAdmissionNotification(
  event: AdmissionNotificationLike,
  extras?: AdapterExtras
): AuditEventInput {
  if (event.type === 'admission.requested') {
    return applyExtras(
      {
        action: event.type,
        outcome: 'succeeded',
        source: 'account-admission',
        operationId: event.operationId,
        actor: { kind: 'user', id: event.userId },
        subject: { type: 'user', id: event.userId },
        metadata: {},
      },
      extras
    )
  }

  if (event.type === 'admission.invitation_granted') {
    return applyExtras(
      {
        action: event.type,
        outcome: 'succeeded',
        source: 'account-admission',
        operationId: event.operationId,
        actor: { kind: 'operator' },
        subject: { type: 'user', id: event.userId },
        metadata: { initiatedBy: 'operator' },
      },
      extras
    )
  }

  const isOperator = event.source === 'operator'
  const actor: AuditActorInput = isOperator
    ? { kind: 'operator', id: event.actorId }
    : event.actorId !== null
      ? { kind: 'user', id: event.actorId }
      : { kind: 'system' }

  const metadata: Record<string, unknown> = {}
  if (isOperator) metadata.initiatedBy = 'operator'

  return applyExtras(
    {
      action: event.type,
      outcome: event.type === 'admission.rejected' ? 'denied' : 'succeeded',
      source: 'account-admission',
      operationId: event.operationId,
      recordedAt: event.decidedAt,
      actor,
      subject: { type: 'user', id: event.userId },
      metadata,
    },
    extras
  )
}

/**
 * Map an `@kevinjohn/adonisjs-confirm-action-with-password` lifecycle event into an
 * `AuditEventInput`.
 *
 * Records the stable `operation` and optional `scope` key from `ConfirmationRequest` without
 * accepting raw proof tokens or arbitrary intent payloads.
 *
 * @example
 * ```ts
 * import { fromPasswordConfirmation } from '@kevinjohn/adonisjs-audit-log/adapters'
 *
 * await auditLog.record(
 *   fromPasswordConfirmation({
 *     step: 'spent',
 *     userId: user.id,
 *     operation: 'transfer-ownership',
 *     scope: team.id,
 *   }),
 *   { client: trx }
 * )
 * ```
 */
export function fromPasswordConfirmation(
  input: PasswordConfirmationEventLike,
  extras?: AdapterExtras
): AuditEventInput {
  const metadata: Record<string, unknown> = {}
  if (input.operation !== undefined && input.operation !== null) {
    metadata.operation = input.operation
  }

  return applyExtras(
    {
      action: `password_confirmation.${input.step}`,
      outcome: input.step === 'denied' || input.step === 'expired' ? 'denied' : 'succeeded',
      source: 'confirm-action-with-password',
      operationId: input.operationId ?? null,
      requestId: input.requestId ?? null,
      actor: { kind: 'user', id: input.userId },
      scope:
        input.scope !== undefined && input.scope !== null
          ? { type: extras?.scopeType ?? 'resource', id: input.scope }
          : null,
      subject: { type: 'user', id: input.userId },
      metadata,
    },
    extras
  )
}
