/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { InvalidArgumentsException, RuntimeException } from '@adonisjs/core/exceptions'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'
import { AuditLog, defineConfig, errors } from '../index.ts'
import type { AuditQueryClient } from '../src/types.ts'
import { makeTestAuditFixture } from './helpers/database.ts'

test.group('AuditLog.record and recordMany', () => {
  test('records and reads back a full dual-identity event with redacted metadata', async ({
    assert,
    cleanup,
  }) => {
    const fixed = DateTime.fromISO('2026-12-11T15:30:00.123Z', { zone: 'utc' })
    const fixture = await makeTestAuditFixture({ clock: () => fixed })
    cleanup(() => fixture.close())

    const result = await fixture.auditLog.record({
      action: 'membership.role.changed',
      outcome: 'succeeded',
      source: 'access-control',
      operationId: 'op-100',
      requestId: 'req-abc',
      actor: { kind: 'operator', id: 7, incarnation: 'inc-op-1' },
      effectiveActor: {
        id: 'user-99',
        incarnation: 'inc-user-2',
        modeId: 'mode-5',
        access: 'edit',
      },
      scope: { type: 'team', id: 12 },
      subject: { type: 'user', id: 'user-99' },
      metadata: {
        fromRole: 'member',
        toRole: 'admin',
        confirmationToken: 'do-not-persist',
      },
    })

    assert.equal(result.kind, 'recorded')
    assert.isString(result.id)

    const page = await fixture.auditLog.list()
    assert.equal(page.items.length, 1)
    assert.deepEqual(page.items[0], {
      id: result.id,
      recordedAt: '2026-12-11T15:30:00.123Z',
      action: 'membership.role.changed',
      outcome: 'succeeded',
      source: 'access-control',
      operationId: 'op-100',
      requestId: 'req-abc',
      actor: { kind: 'operator', id: '7', incarnation: 'inc-op-1' },
      effectiveActor: {
        id: 'user-99',
        incarnation: 'inc-user-2',
        modeId: 'mode-5',
        access: 'edit',
      },
      scope: { type: 'team', id: '12' },
      subject: { type: 'user', id: 'user-99' },
      metadata: {
        fromRole: 'member',
        toRole: 'admin',
        confirmationToken: '[REDACTED]',
      },
    })
  })

  test('commits and rolls back atomically with a Lucid transaction', async ({
    assert,
    cleanup,
  }) => {
    const fixed = DateTime.fromISO('2026-12-11T15:30:00.123Z', { zone: 'utc' })
    const fixture = await makeTestAuditFixture({ clock: () => fixed })
    cleanup(() => fixture.close())
    await fixture.db.connection('primary').schema.createTable('account_state', (table) => {
      table.integer('id').primary()
      table.string('email').notNullable()
    })
    await fixture.db.table('account_state').insert({ id: 1, email: 'before@example.test' })

    const event = {
      action: 'account.email.changed',
      outcome: 'succeeded' as const,
      source: 'account-kit',
      operationId: 'email-change-1',
      requestId: 'request-1',
      actor: { kind: 'operator' as const, id: 'operator-8', incarnation: 'operator-session-2' },
      effectiveActor: {
        id: 'user-42',
        incarnation: 'user-session-9',
        modeId: 'masquerade-6',
        access: 'view' as const,
      },
      scope: { type: 'team', id: 'team-3' },
      subject: { type: 'user', id: 'user-42' },
      metadata: { previousEmail: 'before@example.test', nextEmail: 'after@example.test' },
    }

    await assert.rejects(async () => {
      await fixture.db.transaction(async (trx) => {
        await trx.from('account_state').where('id', 1).update({ email: 'after@example.test' })
        await fixture.auditLog.record(event, { client: trx })
        throw new RuntimeException('intentional rollback')
      })
    }, /intentional rollback/)

    const rolledBackAccount = await fixture.db.from('account_state').where('id', 1).first()
    assert.equal(rolledBackAccount?.email, 'before@example.test')
    const afterRollback = await fixture.auditLog.list()
    assert.equal(afterRollback.items.length, 0)

    await fixture.db.transaction(async (trx) => {
      await trx.from('account_state').where('id', 1).update({ email: 'after@example.test' })
      await fixture.auditLog.record(event, { client: trx })
    })

    const committedAccount = await fixture.db.from('account_state').where('id', 1).first()
    assert.equal(committedAccount?.email, 'after@example.test')
    const afterCommit = await fixture.auditLog.list()
    assert.equal(afterCommit.items.length, 1)
    assert.deepEqual(afterCommit.items[0], {
      id: afterCommit.items[0].id,
      recordedAt: '2026-12-11T15:30:00.123Z',
      action: 'account.email.changed',
      outcome: 'succeeded',
      source: 'account-kit',
      operationId: 'email-change-1',
      requestId: 'request-1',
      actor: { kind: 'operator', id: 'operator-8', incarnation: 'operator-session-2' },
      effectiveActor: {
        id: 'user-42',
        incarnation: 'user-session-9',
        modeId: 'masquerade-6',
        access: 'view',
      },
      scope: { type: 'team', id: 'team-3' },
      subject: { type: 'user', id: 'user-42' },
      metadata: { previousEmail: 'before@example.test', nextEmail: 'after@example.test' },
    })
  })

  test('deduplicates repeated (source, operationId, action) without aborting a PostgreSQL transaction', async ({
    assert,
    cleanup,
  }) => {
    const fixture = await makeTestAuditFixture()
    cleanup(() => fixture.close())

    const event = {
      action: 'account.credentials.password_change',
      outcome: 'succeeded' as const,
      source: 'account-kit',
      operationId: 'op-retry-1',
      actor: { kind: 'user' as const, id: '42' },
    }

    const first = await fixture.auditLog.record(event)
    assert.equal(first.kind, 'recorded')

    let followUpId: string | null = null
    await fixture.db.transaction(async (trx) => {
      const duplicate = await fixture.auditLog.record(event, { client: trx })
      assert.deepEqual(duplicate, { kind: 'duplicate', id: null })

      // Different action sharing the same operationId is allowed and proves the transaction is not aborted (25P02).
      const followUp = await fixture.auditLog.record(
        { ...event, action: 'account.sessions.revoked' },
        { client: trx }
      )
      assert.equal(followUp.kind, 'recorded')
      followUpId = followUp.id
    })

    assert.isNotNull(followUpId)
    const afterRetry = await fixture.auditLog.list()
    assert.equal(afterRetry.items.length, 2)
  })

  test('handles concurrent writes with the same operationId cleanly', async ({
    assert,
    cleanup,
  }) => {
    const fixture = await makeTestAuditFixture()
    cleanup(() => fixture.close())

    const event = {
      action: 'account.password.reset',
      outcome: 'succeeded' as const,
      source: 'account-kit',
      operationId: 'op-concurrent-1',
      actor: { kind: 'user' as const, id: '5' },
    }

    const outcomes = await Promise.all([
      fixture.auditLog.record(event),
      fixture.auditLog.record(event),
      fixture.auditLog.record(event),
    ])

    assert.equal(outcomes.filter((o) => o.kind === 'recorded').length, 1)
    assert.equal(outcomes.filter((o) => o.kind === 'duplicate').length, 2)
    const afterConcurrent = await fixture.auditLog.list()
    assert.equal(afterConcurrent.items.length, 1)
  })

  test('validates events synchronously before touching an active transaction', async ({
    assert,
    cleanup,
  }) => {
    const fixture = await makeTestAuditFixture()
    cleanup(() => fixture.close())

    await fixture.db.transaction(async (trx) => {
      await assert.rejects(
        () =>
          fixture.auditLog.record(
            {
              action: 'INVALID ACTION',
              outcome: 'succeeded',
              source: 'app',
              actor: { kind: 'system' },
            },
            { client: trx }
          ),
        errors.E_AUDIT_INVALID_EVENT
      )

      // Transaction remains healthy because validation threw before any SQL executed.
      const saved = await fixture.auditLog.record(
        {
          action: 'app.still_healthy',
          outcome: 'succeeded',
          source: 'app',
          actor: { kind: 'system' },
        },
        { client: trx }
      )
      assert.equal(saved.kind, 'recorded')
    })

    const afterHealthy = await fixture.auditLog.list()
    assert.equal(afterHealthy.items.length, 1)
  })

  test('recordMany validates all events before inserting any and preserves order', async ({
    assert,
    cleanup,
  }) => {
    const fixture = await makeTestAuditFixture()
    cleanup(() => fixture.close())

    assert.deepEqual(await fixture.auditLog.recordMany([]), [])

    await assert.rejects(
      () => fixture.auditLog.recordMany('not-array' as unknown as []),
      InvalidArgumentsException
    )

    await assert.rejects(
      () =>
        fixture.auditLog.recordMany([
          {
            action: 'app.first',
            outcome: 'succeeded',
            source: 'app',
            actor: { kind: 'system' },
          },
          {
            action: 'bad',
            outcome: 'succeeded',
            source: 'app',
            actor: { kind: 'system' },
          },
        ]),
      errors.E_AUDIT_INVALID_EVENT
    )
    const afterInvalidBatch = await fixture.auditLog.list()
    assert.equal(afterInvalidBatch.items.length, 0)

    const results = await fixture.auditLog.recordMany([
      {
        action: 'app.first',
        outcome: 'succeeded',
        source: 'app',
        actor: { kind: 'system' },
      },
      {
        action: 'app.second',
        outcome: 'denied',
        source: 'app',
        actor: { kind: 'anonymous' },
      },
    ])
    assert.equal(results.length, 2)
    assert.isTrue(results.every((entry) => entry.kind === 'recorded'))
  })

  test('rejects invalid event fields, detached AuditLog, and unsupported dialects', async ({
    assert,
  }) => {
    const detached = new AuditLog(defineConfig())
    await assert.rejects(
      () =>
        detached.record({
          action: 'app.test',
          outcome: 'succeeded',
          source: 'app',
          actor: { kind: 'system' },
        }),
      RuntimeException
    )

    await assert.rejects(
      () =>
        detached.record({
          action: 'app.test',
          outcome: 'succeeded',
          source: 'app',
          actor: { kind: 'user' },
        }),
      errors.E_AUDIT_INVALID_EVENT
    )

    await assert.rejects(
      () =>
        detached.record({
          action: 'app.test',
          outcome: 'succeeded',
          source: 'app',
          actor: { kind: 'user', id: 'bad\nid' },
        }),
      errors.E_AUDIT_INVALID_EVENT
    )

    await assert.rejects(
      () =>
        detached.record({
          action: 'app.test',
          outcome: 'succeeded',
          source: 'app',
          actor: { kind: 'user', id: '1' },
          recordedAt: '2026-12-11T12:00:00',
        }),
      errors.E_AUDIT_INVALID_EVENT
    )

    const fakeMysql = { dialect: { name: 'mysql' } } as unknown as AuditQueryClient
    await assert.rejects(
      () =>
        detached.record(
          {
            action: 'app.test',
            outcome: 'succeeded',
            source: 'app',
            actor: { kind: 'system' },
          },
          { client: fakeMysql }
        ),
      errors.E_AUDIT_UNSUPPORTED_DIALECT
    )
  })
})
