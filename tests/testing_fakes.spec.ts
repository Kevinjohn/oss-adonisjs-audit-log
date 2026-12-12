/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { AssertionError } from 'node:assert'
import { test } from '@japa/runner'
import { AuditLog, defineConfig, errors } from '../index.ts'
import { AuditLogFakes } from '../src/testing/main.ts'

test.group('AuditLogFakes', () => {
  test('captures validated, redacted events in memory and supports disposal', async ({
    assert,
  }) => {
    const auditLog = new AuditLog(defineConfig())
    const fake = AuditLogFakes.install(auditLog)

    try {
      const first = await auditLog.record({
        action: 'account.password.changed',
        outcome: 'succeeded',
        source: 'account-kit',
        operationId: 'op-1',
        actor: { kind: 'user', id: '42' },
        metadata: { password: 'secret-value', step: 'done' },
      })
      assert.deepEqual(first, { kind: 'recorded', id: '1' })

      const dup = await auditLog.record({
        action: 'account.password.changed',
        outcome: 'succeeded',
        source: 'account-kit',
        operationId: 'op-1',
        actor: { kind: 'user', id: '42' },
      })
      assert.deepEqual(dup, { kind: 'duplicate', id: null })

      assert.equal(fake.events.length, 1)
      assert.equal(fake.recorded().length, 1)
      assert.equal(fake.recorded('account.').length, 1)
      assert.equal(fake.recorded('membership.').length, 0)

      const matched = fake.assertRecorded(
        'account.password.changed',
        (entry) => entry.event.actor.id === '42'
      )
      assert.equal(matched.event.metadata.password, '[REDACTED]')
      assert.isFalse(matched.transactional)

      fake.assertRecorded('account.')
      fake.assertNotRecorded('membership.removed')
      fake.assertNotRecorded('account.password.changed', (entry) => entry.transactional)

      assert.throws(() => fake.assertRecorded('membership.added'), AssertionError)
      assert.throws(
        () => fake.assertRecorded('account.password.changed', (entry) => entry.transactional),
        AssertionError
      )
      assert.throws(() => fake.assertNotRecorded('account.password.changed'), AssertionError)
      assert.throws(
        () =>
          fake.assertNotRecorded(
            'account.',
            (entry) => entry.event.metadata.password === '[REDACTED]'
          ),
        AssertionError
      )

      await assert.rejects(
        () =>
          auditLog.record({
            action: 'INVALID',
            outcome: 'succeeded',
            source: 'app',
            actor: { kind: 'system' },
          }),
        errors.E_AUDIT_INVALID_EVENT
      )

      fake.clear()
      assert.equal(fake.events.length, 0)
      assert.throws(() => fake.assertRecorded('account.password.changed'), AssertionError)
    } finally {
      fake[Symbol.dispose]()
    }

    AuditLogFakes.restore(auditLog)
  })
})
