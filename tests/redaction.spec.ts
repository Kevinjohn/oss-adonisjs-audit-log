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
import { prepareAuditMetadata } from '../src/redaction.ts'

const defaults = {
  redactKeys: [] as readonly string[],
  maxDepth: 5,
  maxBytes: 16_384,
}

test.group('prepareAuditMetadata', () => {
  test('scrubs built-in sensitive keys recursively and drops undefined values', ({ assert }) => {
    const prepared = prepareAuditMetadata(
      {
        reason: 'support',
        passwordHash: 'never-store',
        nested: {
          accessToken: 'tok-123',
          resetProof: 'proof-abc',
          sessionCookie: 'sid=xyz',
          safeCount: 3,
          omitted: undefined,
        },
        items: [
          {
            'apiKey': 'k-1',
            'x-api-key': 'k-2',
            'private-key': 'pk-1',
            'session-id': 'sid-1',
            'recovery-code': 'rc-1',
            'label': 'ok',
          },
        ],
      },
      defaults
    )
    assert.deepEqual(prepared.value, {
      reason: 'support',
      passwordHash: '[REDACTED]',
      nested: {
        accessToken: '[REDACTED]',
        resetProof: '[REDACTED]',
        sessionCookie: '[REDACTED]',
        safeCount: 3,
      },
      items: [
        {
          'apiKey': '[REDACTED]',
          'x-api-key': '[REDACTED]',
          'private-key': '[REDACTED]',
          'session-id': '[REDACTED]',
          'recovery-code': '[REDACTED]',
          'label': 'ok',
        },
      ],
    })
  })

  test('applies extra redactKeys and custom redactor callback', ({ assert }) => {
    const prepared = prepareAuditMetadata(
      { emailAddress: 'alice@example.test', note: 'hello' },
      {
        ...defaults,
        redactKeys: ['email'],
        redact: (meta) => ({ ...meta, note: 'trimmed' }),
      }
    )
    assert.deepEqual(prepared.value, { emailAddress: '[REDACTED]', note: 'trimmed' })
  })

  test('rejects non-plain values, circular refs, forbidden keys, and excessive depth', ({
    assert,
  }) => {
    assert.throws(
      () => prepareAuditMetadata([] as unknown as Record<string, unknown>, defaults),
      errors.E_AUDIT_INVALID_EVENT
    )
    assert.throws(
      () => prepareAuditMetadata({ when: new Date() }, defaults),
      errors.E_AUDIT_INVALID_EVENT
    )
    assert.throws(
      () => prepareAuditMetadata({ err: new Error('boom') }, defaults),
      errors.E_AUDIT_INVALID_EVENT
    )
    assert.throws(
      () => prepareAuditMetadata({ bad: Number.NaN }, defaults),
      errors.E_AUDIT_INVALID_EVENT
    )
    assert.throws(
      () => prepareAuditMetadata({ fn: () => {} }, defaults),
      errors.E_AUDIT_INVALID_EVENT
    )
    assert.throws(
      () => prepareAuditMetadata({ constructor: 'bad' }, defaults),
      errors.E_AUDIT_INVALID_EVENT
    )

    const circular: Record<string, unknown> = {}
    circular.self = circular
    assert.throws(() => prepareAuditMetadata(circular, defaults), errors.E_AUDIT_INVALID_EVENT)

    assert.throws(
      () =>
        prepareAuditMetadata({ a: { b: { c: { d: 'too-deep' } } } }, { ...defaults, maxDepth: 3 }),
      errors.E_AUDIT_INVALID_EVENT
    )

    assert.throws(
      () =>
        prepareAuditMetadata(
          { ok: true },
          { ...defaults, redact: () => 'invalid' as unknown as Record<string, string> }
        ),
      errors.E_AUDIT_INVALID_EVENT
    )
  })

  test('rejects metadata exceeding configured UTF-8 byte cap with actual and max bytes', ({
    assert,
  }) => {
    try {
      prepareAuditMetadata({ text: 'é'.repeat(200) }, { ...defaults, maxBytes: 256 })
      assert.fail('Expected E_AUDIT_METADATA_TOO_LARGE')
    } catch (error) {
      assert.instanceOf(error, errors.E_AUDIT_METADATA_TOO_LARGE)
      if (error instanceof errors.E_AUDIT_METADATA_TOO_LARGE) {
        assert.isAbove(error.actualBytes, 256)
        assert.equal(error.maxBytes, 256)
      }
    }
  })
})
