/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { InvalidArgumentsException, RuntimeException } from '@adonisjs/core/exceptions'
import { DateTime } from 'luxon'
import { E_AUDIT_INVALID_EVENT } from './errors.ts'

/** Strict UTC ISO-8601 form used for persisted audit timestamps. */
export const STRICT_UTC_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

function parseUtcIso(
  value: DateTime | Date | string,
  label: string
): { ok: true; iso: string } | { ok: false; message: string } {
  let parsed: DateTime
  if (DateTime.isDateTime(value)) {
    parsed = value.toUTC()
  } else if (value instanceof Date) {
    parsed = DateTime.fromJSDate(value, { zone: 'utc' })
  } else if (typeof value === 'string') {
    if (!/(?:Z|[+-]\d{2}:?\d{2})$/.test(value)) {
      return { ok: false, message: `${label} must include a timezone offset or Z suffix` }
    }
    parsed = DateTime.fromISO(value, { zone: 'utc' })
  } else {
    return { ok: false, message: `${label} must be a DateTime, Date, or ISO-8601 string` }
  }
  if (!parsed.isValid) {
    return { ok: false, message: `${label} is not a valid timestamp` }
  }
  const iso = parsed.toISO({ includeOffset: true, suppressMilliseconds: false })
  if (!iso || !STRICT_UTC_ISO.test(iso)) {
    return { ok: false, message: `${label} could not be formatted as UTC ISO-8601` }
  }
  return { ok: true, iso }
}

/**
 * Convert a caller-supplied event `recordedAt` value into a canonical UTC
 * `YYYY-MM-DDTHH:mm:ss.sssZ` timestamp string.
 *
 * @throws `E_AUDIT_INVALID_EVENT` when the timestamp is invalid or carries no timezone offset.
 */
export function normalizeAuditTimestamp(value: DateTime | Date | string, label: string): string {
  const result = parseUtcIso(value, label)
  if (!result.ok) {
    throw new E_AUDIT_INVALID_EVENT(result.message)
  }
  return result.iso
}

/**
 * Convert a query or prune boundary (`from`, `to`, `before`) into a canonical UTC
 * `YYYY-MM-DDTHH:mm:ss.sssZ` timestamp string.
 *
 * @throws `InvalidArgumentsException` when the timestamp is invalid or carries no timezone offset.
 */
export function normalizeQueryTimestamp(value: DateTime | Date | string, label: string): string {
  const result = parseUtcIso(value, label)
  if (!result.ok) {
    throw new InvalidArgumentsException(`audit-log: ${result.message}`)
  }
  return result.iso
}

/**
 * Normalize a persisted `recorded_at` value returned by SQLite or PostgreSQL into UTC ISO-8601.
 *
 * @throws `RuntimeException` when a persisted database row holds an unreadable timestamp.
 */
export function readStoredTimestamp(value: unknown): string {
  if (typeof value === 'string' && STRICT_UTC_ISO.test(value)) {
    return value
  }
  if (value instanceof Date) {
    const result = parseUtcIso(value, 'recordedAt')
    if (result.ok) return result.iso
  }
  if (typeof value === 'string') {
    const parsed = DateTime.fromISO(value, { zone: 'utc' })
    if (parsed.isValid) {
      const iso = parsed.toISO({ includeOffset: true, suppressMilliseconds: false })
      if (iso && STRICT_UTC_ISO.test(iso)) return iso
    }
  }
  throw new RuntimeException('audit-log: stored audit timestamp is unreadable')
}
