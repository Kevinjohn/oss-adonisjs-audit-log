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
import { errors } from '../index.ts'
import { makeTestAuditFixture } from './helpers/database.ts'

test.group('AuditLog.list', () => {
  test('paginates deterministically by (recordedAt DESC, id DESC) across tied timestamps', async ({
    assert,
    cleanup,
  }) => {
    const fixture = await makeTestAuditFixture()
    cleanup(() => fixture.close())

    const recordedIds: string[] = []
    const timestamps = [
      '2026-12-11T10:00:00.000Z',
      '2026-12-11T10:00:01.000Z',
      '2026-12-11T10:00:01.000Z',
      '2026-12-11T10:00:01.000Z',
      '2026-12-11T10:00:02.000Z',
    ]

    for (const [index, recordedAt] of timestamps.entries()) {
      const outcome = await fixture.auditLog.record({
        action: `app.step_${index}`,
        outcome: 'succeeded',
        source: 'app',
        actor: { kind: 'system' },
        recordedAt,
      })
      if (outcome.kind === 'recorded') recordedIds.push(outcome.id)
    }

    const collected: string[] = []
    let cursor: string | null = null
    let pages = 0

    while (true) {
      const page = await fixture.auditLog.list({ limit: 2, cursor })
      pages += 1
      for (const item of page.items) collected.push(item.id)
      if (!page.hasMore) {
        assert.isNull(page.nextCursor)
        break
      }
      assert.isString(page.nextCursor)
      cursor = page.nextCursor
    }

    assert.equal(pages, 3)
    assert.deepEqual(collected, [...recordedIds].reverse())
  })

  test('filters by scope, actor, effectiveActor, subject, actionPrefix, outcome, and time window', async ({
    assert,
    cleanup,
  }) => {
    const fixture = await makeTestAuditFixture()
    cleanup(() => fixture.close())

    await fixture.auditLog.recordMany([
      {
        action: 'membership.added',
        outcome: 'succeeded',
        source: 'access-control',
        actor: { kind: 'user', id: '1' },
        scope: { type: 'team', id: 'team-a' },
        subject: { type: 'user', id: '2' },
        requestId: 'req-1',
        operationId: 'op-1',
        recordedAt: '2026-12-10T09:00:00.000Z',
      },
      {
        action: 'membership.role_changed',
        outcome: 'succeeded',
        source: 'access-control',
        actor: { kind: 'operator', id: '99' },
        effectiveActor: { id: '1', modeId: 'm-1', access: 'edit' },
        scope: { type: 'team', id: 'team-a' },
        subject: { type: 'user', id: '2' },
        requestId: 'req-2',
        recordedAt: '2026-12-10T10:00:00.000Z',
      },
      {
        action: 'origin.write.rejected',
        outcome: 'denied',
        source: 'origin-guard',
        actor: { kind: 'anonymous' },
        recordedAt: '2026-12-10T11:00:00.000Z',
      },
      {
        action: 'membership_extra.other',
        outcome: 'failed',
        source: 'app',
        actor: { kind: 'system' },
        recordedAt: '2026-12-10T12:00:00.000Z',
      },
    ])

    const teamPage = await fixture.auditLog.list({
      scope: { type: 'team', id: 'team-a' },
      actionPrefix: 'membership.',
    })
    assert.equal(teamPage.items.length, 2)

    // Ensure LIKE wildcard characters in actionPrefix are escaped rather than acting as wildcards.
    const literalPrefix = await fixture.auditLog.list({ actionPrefix: 'membership_' })
    assert.deepEqual(
      literalPrefix.items.map((item) => item.action),
      ['membership_extra.other']
    )

    const effectivePage = await fixture.auditLog.list({ effectiveActorId: '1' })
    assert.deepEqual(
      effectivePage.items.map((item) => item.action),
      ['membership.role_changed']
    )

    const deniedPage = await fixture.auditLog.list({
      outcome: 'denied',
      source: 'origin-guard',
      actorKind: 'anonymous',
    })
    assert.equal(deniedPage.items.length, 1)

    const bounded = await fixture.auditLog.list({
      from: '2026-12-10T09:30:00.000Z',
      to: '2026-12-10T11:30:00.000Z',
    })
    assert.deepEqual(
      bounded.items.map((item) => item.action),
      ['origin.write.rejected', 'membership.role_changed']
    )

    const byIds = await fixture.auditLog.list({
      actorId: '1',
      subject: { type: 'user', id: '2' },
      action: 'membership.added',
      requestId: 'req-1',
      operationId: 'op-1',
    })
    assert.equal(byIds.items.length, 1)
  })

  test('rejects out-of-range limits, invalid time bounds, and malformed cursors', async ({
    assert,
    cleanup,
  }) => {
    const fixture = await makeTestAuditFixture()
    cleanup(() => fixture.close())

    await assert.rejects(() => fixture.auditLog.list({ limit: 0 }), InvalidArgumentsException)
    await assert.rejects(() => fixture.auditLog.list({ limit: 101 }), InvalidArgumentsException)
    await assert.rejects(
      () => fixture.auditLog.list({ from: '2026-12-10T10:00:00' }),
      InvalidArgumentsException
    )
    await assert.rejects(
      () => fixture.auditLog.list({ to: 'not-a-timestampZ' }),
      InvalidArgumentsException
    )
    await assert.rejects(
      () => fixture.auditLog.list({ cursor: 'not-a-valid-cursor!' }),
      errors.E_AUDIT_INVALID_CURSOR
    )
    const overflowCursor = Buffer.from(
      JSON.stringify({ r: '2026-12-11T10:00:00.000Z', i: '99999999999999999999' })
    ).toString('base64url')
    await assert.rejects(
      () => fixture.auditLog.list({ cursor: overflowCursor }),
      errors.E_AUDIT_INVALID_CURSOR
    )
  })
})
