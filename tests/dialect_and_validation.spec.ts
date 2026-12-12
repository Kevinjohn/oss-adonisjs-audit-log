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
import { createAuditEventsTableV1, defineConfig, errors } from '../index.ts'
import { mapDatabaseRowToRecord, readAffectedRowCount, readInsertedId } from '../src/dialect.ts'
import { prepareAuditEvent } from '../src/event_validation.ts'
import { normalizeAuditTimestamp, readStoredTimestamp } from '../src/timestamps.ts'

test.group('timestamps, dialect normalization, and schema validation', () => {
  test('normalizes DateTime, Date, and offset ISO timestamps and rejects invalid values', ({
    assert,
  }) => {
    assert.equal(
      normalizeAuditTimestamp(DateTime.fromISO('2026-12-11T10:00:00+02:00'), 'recordedAt'),
      '2026-12-11T08:00:00.000Z'
    )
    assert.equal(
      normalizeAuditTimestamp(new Date('2026-12-11T10:00:00.500Z'), 'recordedAt'),
      '2026-12-11T10:00:00.500Z'
    )
    assert.equal(
      normalizeAuditTimestamp('2026-12-11T10:00:00+00:00', 'recordedAt'),
      '2026-12-11T10:00:00.000Z'
    )

    assert.throws(
      () => normalizeAuditTimestamp('2026-12-11T10:00:00', 'recordedAt'),
      errors.E_AUDIT_INVALID_EVENT
    )
    assert.throws(
      () => normalizeAuditTimestamp('not-a-dateZ', 'recordedAt'),
      errors.E_AUDIT_INVALID_EVENT
    )
    assert.throws(
      () => normalizeAuditTimestamp(new Date('invalid'), 'recordedAt'),
      errors.E_AUDIT_INVALID_EVENT
    )
    assert.throws(
      () => normalizeAuditTimestamp(12345 as unknown as string, 'recordedAt'),
      errors.E_AUDIT_INVALID_EVENT
    )

    assert.equal(readStoredTimestamp('2026-12-11T10:00:00.000Z'), '2026-12-11T10:00:00.000Z')
    assert.equal(
      readStoredTimestamp(new Date('2026-12-11T10:00:00.000Z')),
      '2026-12-11T10:00:00.000Z'
    )
    assert.equal(readStoredTimestamp('2026-12-11T10:00:00+00:00'), '2026-12-11T10:00:00.000Z')
    assert.throws(() => readStoredTimestamp(42), RuntimeException)
    assert.throws(() => readStoredTimestamp('invalid'), RuntimeException)
  })

  test('normalizes inserted IDs, affected row counts, and rejects corrupt stored database rows', ({
    assert,
  }) => {
    assert.isNull(readInsertedId([]))
    assert.isNull(readInsertedId(null))
    assert.equal(readInsertedId([12]), '12')
    assert.equal(readInsertedId([12n]), '12')
    assert.equal(readInsertedId(['99']), '99')
    assert.equal(readInsertedId([{ id: 7 }]), '7')
    assert.equal(readInsertedId([{ id: 8n }]), '8')
    assert.equal(readInsertedId([{ id: '15' }]), '15')
    assert.isNull(readInsertedId([{}]))

    assert.equal(readAffectedRowCount(3), 3)
    assert.equal(readAffectedRowCount([4]), 4)
    assert.equal(readAffectedRowCount([{ id: 1 }, { id: 2 }]), 2)
    assert.equal(readAffectedRowCount({ rows: [{ id: 1 }] }), 1)
    assert.equal(readAffectedRowCount({ rowCount: 5 }), 5)
    assert.equal(readAffectedRowCount(null), 0)

    const validRow = {
      id: 1,
      recorded_at: '2026-12-11T10:00:00.000Z',
      action: 'app.test',
      outcome: 'succeeded',
      source: 'app',
      operation_id: null,
      request_id: null,
      actor_kind: 'system',
      actor_id: null,
      actor_incarnation: null,
      effective_actor_id: null,
      effective_actor_incarnation: null,
      masquerade_mode_id: null,
      masquerade_access: null,
      scope_type: null,
      scope_id: null,
      subject_type: null,
      subject_id: null,
      metadata: { ok: true },
    }
    assert.deepEqual(mapDatabaseRowToRecord(validRow).metadata, { ok: true })

    assert.throws(() => mapDatabaseRowToRecord(null), RuntimeException)
    assert.throws(() => mapDatabaseRowToRecord({ ...validRow, action: null }), RuntimeException)
    assert.throws(() => mapDatabaseRowToRecord({ ...validRow, outcome: 'bogus' }), RuntimeException)
    assert.throws(
      () => mapDatabaseRowToRecord({ ...validRow, actor_kind: 'bot' }),
      RuntimeException
    )
    assert.throws(
      () =>
        mapDatabaseRowToRecord({
          ...validRow,
          effective_actor_id: '2',
          masquerade_access: 'superuser',
        }),
      RuntimeException
    )
    assert.throws(
      () => mapDatabaseRowToRecord({ ...validRow, metadata: '{bad-json' }),
      RuntimeException
    )
    assert.throws(() => mapDatabaseRowToRecord({ ...validRow, metadata: '[]' }), RuntimeException)
    assert.throws(() => mapDatabaseRowToRecord({ ...validRow, metadata: 123 }), RuntimeException)
  })

  test('validates all remaining event input error branches and schema tableName guard', ({
    assert,
  }) => {
    const config = defineConfig()
    assert.throws(() => prepareAuditEvent(null as never, config), errors.E_AUDIT_INVALID_EVENT)
    assert.throws(
      () =>
        prepareAuditEvent(
          { action: 'app.ok', outcome: 'weird' as never, source: 'app', actor: { kind: 'system' } },
          config
        ),
      errors.E_AUDIT_INVALID_EVENT
    )
    assert.throws(
      () =>
        prepareAuditEvent(
          {
            action: 'app.ok',
            outcome: 'succeeded',
            source: 'BAD SOURCE',
            actor: { kind: 'system' },
          },
          config
        ),
      errors.E_AUDIT_INVALID_EVENT
    )
    assert.throws(
      () =>
        prepareAuditEvent(
          { action: 'app.ok', outcome: 'succeeded', source: 'app', actor: null as never },
          config
        ),
      errors.E_AUDIT_INVALID_EVENT
    )
    assert.throws(
      () =>
        prepareAuditEvent(
          {
            action: 'app.ok',
            outcome: 'succeeded',
            source: 'app',
            actor: { kind: 'bot' as never },
          },
          config
        ),
      errors.E_AUDIT_INVALID_EVENT
    )
    assert.throws(
      () =>
        prepareAuditEvent(
          {
            action: 'app.ok',
            outcome: 'succeeded',
            source: 'app',
            actor: { kind: 'user', id: 1.5 },
          },
          config
        ),
      errors.E_AUDIT_INVALID_EVENT
    )
    assert.throws(
      () =>
        prepareAuditEvent(
          {
            action: 'app.ok',
            outcome: 'succeeded',
            source: 'app',
            actor: { kind: 'user', id: {} as never },
          },
          config
        ),
      errors.E_AUDIT_INVALID_EVENT
    )
    assert.throws(
      () =>
        prepareAuditEvent(
          {
            action: 'app.ok',
            outcome: 'succeeded',
            source: 'app',
            actor: { kind: 'user', id: '1' },
            effectiveActor: { id: '2', access: 'full' as never },
          },
          config
        ),
      errors.E_AUDIT_INVALID_EVENT
    )
    assert.throws(
      () =>
        prepareAuditEvent(
          {
            action: 'app.ok',
            outcome: 'succeeded',
            source: 'app',
            actor: { kind: 'user', id: '1' },
            scope: { type: 'BAD TYPE', id: '1' },
          },
          config
        ),
      errors.E_AUDIT_INVALID_EVENT
    )
    assert.throws(
      () =>
        prepareAuditEvent(
          {
            action: 'app.ok',
            outcome: 'succeeded',
            source: 'app',
            actor: { kind: 'user', id: '1' },
            subject: { type: 'user', id: '' },
          },
          config
        ),
      errors.E_AUDIT_INVALID_EVENT
    )

    assert.throws(
      () => createAuditEventsTableV1({} as never, { tableName: 'BAD-NAME' }),
      InvalidArgumentsException
    )
  })
})
