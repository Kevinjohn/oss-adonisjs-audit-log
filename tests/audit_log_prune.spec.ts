/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { InvalidArgumentsException } from '@adonisjs/core/exceptions'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'
import { errors } from '../index.ts'
import { AuditLogFakes } from '../src/testing/main.ts'
import { makeTestAuditFixture } from './helpers/database.ts'

test.group('AuditLog.prune', () => {
  test('deletes old events in bounded batches and records a prune receipt', async ({
    assert,
    cleanup,
  }) => {
    const now = DateTime.fromISO('2026-12-11T12:00:00.000Z', { zone: 'utc' })
    const fixture = await makeTestAuditFixture({ clock: () => now })
    cleanup(() => fixture.close())

    await fixture.auditLog.recordMany([
      {
        action: 'app.old_one',
        outcome: 'succeeded',
        source: 'app',
        actor: { kind: 'system' },
        recordedAt: '2026-08-01T00:00:00.000Z',
      },
      {
        action: 'app.old_two',
        outcome: 'succeeded',
        source: 'app',
        actor: { kind: 'system' },
        recordedAt: '2026-08-02T00:00:00.000Z',
      },
      {
        action: 'app.old_three',
        outcome: 'succeeded',
        source: 'app',
        actor: { kind: 'system' },
        recordedAt: '2026-08-03T00:00:00.000Z',
      },
      {
        action: 'app.recent',
        outcome: 'succeeded',
        source: 'app',
        actor: { kind: 'system' },
        recordedAt: '2026-12-10T00:00:00.000Z',
      },
    ])

    const firstPass = await fixture.auditLog.prune({
      olderThanDays: 90,
      batchSize: 2,
      maxBatches: 1,
    })
    assert.equal(firstPass.deletedCount, 2)
    assert.equal(firstPass.batches, 1)
    assert.isTrue(firstPass.reachedBatchLimit)
    assert.isString(firstPass.receiptId)

    const secondPass = await fixture.auditLog.prune({
      olderThanDays: 90,
      batchSize: 2,
      maxBatches: 5,
      recordReceipt: false,
    })
    assert.equal(secondPass.deletedCount, 1)
    assert.equal(secondPass.batches, 1)
    assert.isFalse(secondPass.reachedBatchLimit)
    assert.isNull(secondPass.receiptId)

    const remaining = await fixture.auditLog.list()
    assert.deepEqual(
      remaining.items.map((item) => item.action),
      ['audit_log.pruned', 'app.recent']
    )
    assert.equal(remaining.items[0]?.metadata.deletedCount, 2)
  })

  test('writes no receipt when zero rows qualify for pruning', async ({ assert, cleanup }) => {
    const fixture = await makeTestAuditFixture()
    cleanup(() => fixture.close())

    const result = await fixture.auditLog.prune({ before: '2020-01-01T00:00:00.000Z' })
    assert.equal(result.deletedCount, 0)
    assert.equal(result.batches, 0)
    assert.isFalse(result.reachedBatchLimit)
    assert.isNull(result.receiptId)
    const after = await fixture.auditLog.list()
    assert.equal(after.items.length, 0)
  })

  test('validates actor eagerly before deleting any rows and isolates prune when faked', async ({
    assert,
    cleanup,
  }) => {
    const now = DateTime.fromISO('2026-12-11T12:00:00.000Z', { zone: 'utc' })
    const fixture = await makeTestAuditFixture({ clock: () => now })
    cleanup(() => fixture.close())

    await fixture.auditLog.record({
      action: 'app.old_event',
      outcome: 'succeeded',
      source: 'app',
      actor: { kind: 'system' },
      recordedAt: '2026-01-01T00:00:00.000Z',
    })

    // Invalid actor must throw before deleting any rows.
    await assert.rejects(
      () =>
        fixture.auditLog.prune({
          olderThanDays: 30,
          actor: { kind: 'user' },
        }),
      errors.E_AUDIT_INVALID_EVENT
    )
    const stillThere = await fixture.auditLog.list()
    assert.equal(stillThere.items.length, 1)

    // When faked, prune operates on fake events and leaves real database rows untouched.
    {
      using fake = AuditLogFakes.install(fixture.auditLog)
      await fixture.auditLog.record({
        action: 'app.fake_old',
        outcome: 'succeeded',
        source: 'app',
        actor: { kind: 'system' },
        recordedAt: '2026-01-01T00:00:00.000Z',
      })
      const fakePrune = await fixture.auditLog.prune({ olderThanDays: 30 })
      assert.equal(fakePrune.deletedCount, 1)
      assert.isString(fakePrune.receiptId)
      assert.equal(fake.events.length, 1)
      assert.equal(fake.events[0]?.event.action, 'audit_log.pruned')
    }

    const dbRowsAfterFake = await fixture.auditLog.list()
    assert.equal(dbRowsAfterFake.items.length, 1)
  })

  test('rejects conflicting, invalid-timestamp, or out-of-range prune options', async ({
    assert,
    cleanup,
  }) => {
    const fixture = await makeTestAuditFixture()
    cleanup(() => fixture.close())

    await assert.rejects(
      () =>
        fixture.auditLog.prune({
          before: '2026-01-01T00:00:00.000Z',
          olderThanDays: 30,
        }),
      InvalidArgumentsException
    )
    await assert.rejects(
      () => fixture.auditLog.prune({ before: '2026-01-01T00:00:00' }),
      InvalidArgumentsException
    )
    await assert.rejects(
      () => fixture.auditLog.prune({ olderThanDays: 0 }),
      InvalidArgumentsException
    )
    await assert.rejects(() => fixture.auditLog.prune({ batchSize: 0 }), InvalidArgumentsException)
    await assert.rejects(() => fixture.auditLog.prune({ maxBatches: 0 }), InvalidArgumentsException)
  })
})
