/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { test } from '@japa/runner'
import {
  fromAccessControlChange,
  fromAccountKitCredentialChange,
  fromAccountKitLifecycle,
  fromAccountKitSessionsRevoked,
  fromAdmissionNotification,
  fromPasswordConfirmation,
  withMasqueradeContext,
} from '../src/adapters/main.ts'
import type { AuditEventInput } from '../src/types.ts'
import { makeTestAuditFixture } from './helpers/database.ts'

test.group('suite adapters', () => {
  test('maps Account Kit credential, session, and lifecycle hooks into valid audit events', async ({
    assert,
    expectTypeOf,
    cleanup,
  }) => {
    const fixture = await makeTestAuditFixture()
    cleanup(() => fixture.close())

    const credEvent = fromAccountKitCredentialChange(
      { id: 42 },
      { operation: 'password_change', operationId: 'op-cred-1', userId: 42 },
      { requestId: 'req-1' }
    )
    expectTypeOf(credEvent).toEqualTypeOf<AuditEventInput>()
    assert.equal(credEvent.action, 'account.credentials.password_change')
    assert.equal(credEvent.operationId, 'op-cred-1')

    // Non-alphabetic or repeated-dot segments still normalize to valid dotted actions.
    const edgeSegmentEvent = fromAccountKitCredentialChange(
      { id: 42 },
      { operation: '2fa.._enabled', operationId: 'op-cred-edge', userId: 42 }
    )
    assert.equal(edgeSegmentEvent.action, 'account.credentials.n_2fa.enabled')
    const emptySegmentEvent = fromAccountKitCredentialChange(
      { id: 42 },
      { operation: '---', operationId: 'op-cred-empty', userId: 42 }
    )
    assert.equal(emptySegmentEvent.action, 'account.credentials.unknown')

    const revokedEvent = fromAccountKitSessionsRevoked(
      { id: 42 },
      { operationId: 'op-rev-1', userId: 42, signInIds: [101, 102, 103] }
    )
    assert.equal(revokedEvent.action, 'account.sessions.revoked')
    assert.deepEqual(revokedEvent.metadata, { count: 3 })

    // Post-commit lifecycle notification for the same operation deduplicates with the transactional row.
    const revokedLifecycleDup = fromAccountKitLifecycle({
      type: 'sessions.revoked',
      userId: 42,
      operationId: 'op-rev-1',
      count: 3,
    })
    assert.equal(revokedLifecycleDup.action, 'account.sessions.revoked')

    const deletedAccount = fromAccountKitLifecycle({
      type: 'account.deleted',
      userId: 42,
      operationId: 'op-del-1',
    })
    assert.equal(deletedAccount.action, 'account.deleted')

    const operatorLifecycle = fromAccountKitLifecycle({
      type: 'invitation.revoked',
      invitationId: 88,
      operationId: 'op-inv-1',
      source: 'operator',
    })
    assert.equal(operatorLifecycle.action, 'account.invitation.revoked')
    assert.deepEqual(operatorLifecycle.actor, { kind: 'operator' })
    assert.deepEqual(operatorLifecycle.subject, { type: 'invitation', id: 88 })

    const systemLifecycle = fromAccountKitLifecycle({
      type: 'invitation.sent',
      invitationId: 91,
      operationId: 'op-inv-91',
    })
    assert.deepEqual(systemLifecycle.actor, { kind: 'system' })

    const outcomes = await fixture.auditLog.recordMany([
      credEvent,
      edgeSegmentEvent,
      emptySegmentEvent,
      revokedEvent,
      revokedLifecycleDup,
      deletedAccount,
      operatorLifecycle,
      systemLifecycle,
    ])
    assert.deepEqual(
      outcomes.map((entry) => entry.kind),
      [
        'recorded',
        'recorded',
        'recorded',
        'recorded',
        'duplicate',
        'recorded',
        'recorded',
        'recorded',
      ]
    )
  })

  test('maps all Access Control MembershipChange variants cleanly', async ({ assert, cleanup }) => {
    const fixture = await makeTestAuditFixture()
    cleanup(() => fixture.close())

    const events = [
      fromAccessControlChange({
        type: 'membership.added',
        scopeId: 'team-1',
        userId: 'u-2',
        actorId: 'u-1',
        role: 'member',
      }),
      fromAccessControlChange({
        type: 'membership.first_member',
        scopeId: 'team-1',
        userId: 'u-1',
        role: 'owner',
      }),
      fromAccessControlChange({
        type: 'membership.invitation_accepted',
        scopeId: 'team-1',
        userId: 'u-3',
        role: 'member',
        invitationId: 77,
      }),
      fromAccessControlChange({
        type: 'membership.role_changed',
        scopeId: 'team-1',
        userId: 'u-2',
        actorId: 'u-1',
        from: 'member',
        to: 'admin',
      }),
      fromAccessControlChange({
        type: 'membership.status_changed',
        scopeId: 'team-1',
        userId: 'u-2',
        actorId: 'u-1',
        from: 'active',
        to: 'suspended',
      }),
      fromAccessControlChange({
        type: 'membership.removed',
        scopeId: 'team-1',
        userId: 'u-2',
        actorId: 'u-1',
        role: 'admin',
        reason: 'removed',
      }),
      fromAccessControlChange({
        type: 'membership.removed',
        scopeId: 'team-1',
        userId: 'u-3',
        actorId: null,
        role: 'member',
        reason: 'account_deleted',
      }),
      fromAccessControlChange({
        type: 'membership.left',
        scopeId: 'team-1',
        userId: 'u-4',
        role: 'member',
      }),
      fromAccessControlChange(
        {
          type: 'membership.granted',
          scopeId: 'team-1',
          userId: 'u-5',
          role: 'viewer',
        },
        { actor: { kind: 'operator', id: 'op-1' } }
      ),
      fromAccessControlChange(
        {
          type: 'membership.ownership_transferred',
          scopeId: 'team-7',
          fromUserId: 'user-1',
          toUserId: 'user-2',
          demotedTo: 'admin',
        },
        {
          scopeType: 'organization',
          masquerade: {
            actorId: 'op-5',
            actorIncarnation: 'op-inc-1',
            effectiveId: 'user-1',
            effectiveIncarnation: 'u-inc-2',
            isMasquerading: true,
            modeId: 'mode-77',
            access: 'edit',
          },
        }
      ),
    ]

    assert.equal(events[2]?.metadata?.invitationId, '77')
    assert.deepEqual(events[6]?.actor, { kind: 'system' })
    assert.deepEqual(events[7]?.actor, { kind: 'user', id: 'u-4' })
    assert.deepEqual(events[8]?.actor, { kind: 'operator', id: 'op-1' })

    const transfer = events[9]!
    assert.equal(transfer.action, 'membership.ownership_transferred')
    assert.deepEqual(transfer.scope, { type: 'organization', id: 'team-7' })
    assert.deepEqual(transfer.actor, {
      kind: 'user',
      id: 'op-5',
      incarnation: 'op-inc-1',
    })
    assert.deepEqual(transfer.effectiveActor, {
      id: 'user-1',
      incarnation: 'u-inc-2',
      modeId: 'mode-77',
      access: 'edit',
    })

    const recorded = await fixture.auditLog.recordMany(events)
    assert.equal(recorded.filter((entry) => entry.kind === 'recorded').length, events.length)
  })

  test('maps Masquerade, Account Admission, and Confirm Action events cleanly', async ({
    assert,
    cleanup,
  }) => {
    const fixture = await makeTestAuditFixture()
    cleanup(() => fixture.close())

    const nonMasquerading = withMasqueradeContext(
      {
        action: 'app.updated',
        outcome: 'succeeded',
        source: 'app',
        actor: { kind: 'user', id: '1' },
      },
      {
        actorId: '1',
        actorIncarnation: 'inc-1',
        effectiveId: '1',
        effectiveIncarnation: 'inc-1',
        isMasquerading: false,
        modeId: null,
        access: null,
      }
    )
    assert.isNull(nonMasquerading.effectiveActor)

    const viewMasquerade = withMasqueradeContext(
      {
        action: 'app.viewed',
        outcome: 'succeeded',
        source: 'app',
        actor: { kind: 'operator', id: 'op-1' },
      },
      {
        actorId: 'op-1',
        actorIncarnation: 'op-inc',
        effectiveId: 'u-1',
        effectiveIncarnation: 'u-inc',
        isMasquerading: true,
        modeId: 'mode-view',
        access: 'view',
      }
    )
    assert.equal(viewMasquerade.actor.kind, 'operator')
    assert.equal(viewMasquerade.effectiveActor?.access, 'view')

    const admissionRequested = fromAdmissionNotification(
      { type: 'admission.requested', userId: 'u-10', operationId: 'op-adm-1' },
      { metadata: { channel: 'web' } }
    )
    assert.equal(admissionRequested.outcome, 'succeeded')
    assert.deepEqual(admissionRequested.actor, { kind: 'user', id: 'u-10' })

    const admissionRejected = fromAdmissionNotification({
      type: 'admission.rejected',
      userId: 'u-9',
      actorId: 'approver-1',
      decidedAt: '2026-04-01T12:00:00.000Z',
      operationId: 'op-adm-2',
    })
    assert.equal(admissionRejected.action, 'admission.rejected')
    assert.equal(admissionRejected.outcome, 'denied')
    assert.deepEqual(admissionRejected.actor, { kind: 'user', id: 'approver-1' })

    const admissionOperator = fromAdmissionNotification({
      type: 'admission.approved',
      userId: 'u-11',
      actorId: null,
      decidedAt: '2026-04-01T12:05:00.000Z',
      operationId: 'op-adm-3',
      source: 'operator',
    })
    assert.deepEqual(admissionOperator.actor, { kind: 'operator', id: null })
    assert.equal(admissionOperator.metadata?.initiatedBy, 'operator')

    const admissionInvitationGranted = fromAdmissionNotification({
      type: 'admission.invitation_granted',
      userId: 'u-12',
      operationId: 'op-adm-5',
      source: 'operator',
    })
    assert.equal(admissionInvitationGranted.action, 'admission.invitation_granted')
    assert.equal(admissionInvitationGranted.outcome, 'succeeded')
    assert.deepEqual(admissionInvitationGranted.actor, { kind: 'operator' })
    assert.equal(admissionInvitationGranted.metadata?.initiatedBy, 'operator')

    const admissionSystem = fromAdmissionNotification({
      type: 'admission.revoked',
      userId: 'u-12',
      actorId: null,
      decidedAt: '2026-04-01T12:10:00.000Z',
      operationId: 'op-adm-4',
    })
    assert.deepEqual(admissionSystem.actor, { kind: 'system' })

    const confirmDenied = fromPasswordConfirmation({
      step: 'denied',
      userId: 'u-9',
      operation: 'account.delete',
      scope: 'u-9',
    })
    assert.equal(confirmDenied.action, 'password_confirmation.denied')
    assert.equal(confirmDenied.outcome, 'denied')
    assert.deepEqual(confirmDenied.scope, { type: 'resource', id: 'u-9' })

    const confirmSpent = fromPasswordConfirmation({
      step: 'spent',
      userId: 'u-9',
    })
    assert.equal(confirmSpent.outcome, 'succeeded')
    assert.isNull(confirmSpent.scope)

    const recorded = await fixture.auditLog.recordMany([
      nonMasquerading,
      viewMasquerade,
      admissionRequested,
      admissionRejected,
      admissionOperator,
      admissionInvitationGranted,
      admissionSystem,
      confirmDenied,
      confirmSpent,
    ])
    assert.equal(recorded.filter((entry) => entry.kind === 'recorded').length, 9)
  })
})
