/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { test } from '@japa/runner'
import { errors } from '../index.ts'
import { decodeAuditCursor, encodeAuditCursor } from '../src/cursor.ts'

test.group('audit cursor', () => {
  test('round-trips a valid (recordedAt, id, order) keyset cursor up to signed 64-bit bigint max', ({
    assert,
  }) => {
    const descRaw = encodeAuditCursor({
      recordedAt: '2026-12-11T10:00:00.123Z',
      id: '9223372036854775807',
    })
    assert.deepEqual(decodeAuditCursor(descRaw), {
      recordedAt: '2026-12-11T10:00:00.123Z',
      id: '9223372036854775807',
      order: 'desc',
    })

    const ascRaw = encodeAuditCursor({
      recordedAt: '2026-12-11T10:00:00.123Z',
      id: '42',
      order: 'asc',
    })
    assert.deepEqual(decodeAuditCursor(ascRaw), {
      recordedAt: '2026-12-11T10:00:00.123Z',
      id: '42',
      order: 'asc',
    })

    // Legacy v0.1 two-field cursors default to descending order.
    const legacyRaw = Buffer.from(
      JSON.stringify({ r: '2026-12-11T10:00:00.123Z', i: '7' }),
      'utf8'
    ).toString('base64url')
    assert.deepEqual(decodeAuditCursor(legacyRaw), {
      recordedAt: '2026-12-11T10:00:00.123Z',
      id: '7',
      order: 'desc',
    })
  })

  test('rejects malformed, oversized, non-calendar, invalid-order, or bigint-overflow cursors', ({
    assert,
  }) => {
    const badCursors = [
      '',
      'a'.repeat(257),
      'not+valid/base64url=',
      Buffer.from('not-json').toString('base64url'),
      Buffer.from('[]').toString('base64url'),
      Buffer.from(JSON.stringify({ r: '2026-12-11T10:00:00.123Z' })).toString('base64url'),
      Buffer.from(JSON.stringify({ r: 'not-a-date', i: '1' })).toString('base64url'),
      Buffer.from(JSON.stringify({ r: '2026-99-99T99:99:99.999Z', i: '1' })).toString('base64url'),
      Buffer.from(JSON.stringify({ r: '2026-12-11T10:00:00.123Z', i: '0' })).toString('base64url'),
      Buffer.from(JSON.stringify({ r: '2026-12-11T10:00:00.123Z', i: '-5' })).toString('base64url'),
      Buffer.from(
        JSON.stringify({ r: '2026-12-11T10:00:00.123Z', i: '9223372036854775808' })
      ).toString('base64url'),
      Buffer.from(
        JSON.stringify({ r: '2026-12-11T10:00:00.123Z', i: '99999999999999999999' })
      ).toString('base64url'),
      Buffer.from(
        JSON.stringify({ r: '2026-12-11T10:00:00.123Z', i: '1', o: 'sideways' })
      ).toString('base64url'),
      Buffer.from(JSON.stringify({ r: '2026-12-11T10:00:00.123Z', i: '1', extra: true })).toString(
        'base64url'
      ),
      Buffer.from(
        JSON.stringify({ r: '2026-12-11T10:00:00.123Z', i: '1', o: 'asc', extra: true })
      ).toString('base64url'),
    ]
    for (const bad of badCursors) {
      assert.throws(() => decodeAuditCursor(bad), errors.E_AUDIT_INVALID_CURSOR)
    }
  })
})
