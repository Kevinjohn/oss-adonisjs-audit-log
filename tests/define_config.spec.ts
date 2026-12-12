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
import { AUDIT_EVENTS_TABLE, defineConfig } from '../index.ts'
import { isResolvedAuditLogConfig } from '../src/define_config.ts'

test.group('defineConfig', () => {
  test('returns validated defaults when called without arguments', ({ assert }) => {
    const config = defineConfig()
    assert.isTrue(isResolvedAuditLogConfig(config))
    assert.equal(config.tableName, AUDIT_EVENTS_TABLE)
    assert.isUndefined(config.connection)
    assert.deepEqual(config.redactKeys, [])
    assert.equal(config.maxMetadataDepth, 5)
    assert.equal(config.maxMetadataBytes, 16_384)
    assert.equal(config.defaultRetentionDays, 90)
    assert.isTrue(config.clock().isValid)
    assert.isTrue(Object.isFrozen(config))
  })

  test('normalizes valid custom options', ({ assert }) => {
    const fixed = DateTime.fromISO('2026-12-11T12:00:00.000Z', { zone: 'utc' })
    const config = defineConfig({
      connection: ' analytics ',
      tableName: 'security_audit_events',
      redactKeys: [' NationalInsurance ', 'TaxId'],
      redact: (meta) => meta,
      maxMetadataDepth: 3,
      maxMetadataBytes: 4096,
      defaultRetentionDays: 365,
      clock: () => fixed,
    })
    assert.equal(config.connection, 'analytics')
    assert.equal(config.tableName, 'security_audit_events')
    assert.deepEqual(config.redactKeys, ['nationalinsurance', 'taxid'])
    assert.equal(config.maxMetadataDepth, 3)
    assert.equal(config.maxMetadataBytes, 4096)
    assert.equal(config.defaultRetentionDays, 365)
    assert.equal(config.clock().toISO(), fixed.toISO())
  })

  test('rejects invalid configuration options with InvalidArgumentsException', ({ assert }) => {
    const invalidInputs: unknown[] = [
      null,
      [],
      { connection: '' },
      { connection: '   ' },
      { tableName: 'bad-name' },
      { tableName: '123_starts_with_digit' },
      { redactKeys: 'password' },
      { redactKeys: [''] },
      { redact: 'not-a-function' },
      { maxMetadataDepth: 0 },
      { maxMetadataDepth: 11 },
      { maxMetadataBytes: 128 },
      { maxMetadataBytes: 100_000 },
      { defaultRetentionDays: 0 },
      { defaultRetentionDays: 4000 },
      { clock: 'not-a-function' },
    ]
    for (const input of invalidInputs) {
      assert.throws(() => defineConfig(input as never), InvalidArgumentsException)
    }
    assert.isFalse(isResolvedAuditLogConfig({ brand: 'other' }))
    assert.isFalse(isResolvedAuditLogConfig(null))
  })
})
