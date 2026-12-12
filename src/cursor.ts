/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { DateTime } from 'luxon'
import { E_AUDIT_INVALID_CURSOR } from './errors.ts'
import type { AuditListOrder } from './types.ts'

/** Decoded keyset pagination boundary for `(recorded_at, id)`. */
export interface DecodedAuditCursor {
  /** Canonical UTC ISO-8601 timestamp of the last row on the previous page. */
  recordedAt: string
  /** Positive signed 64-bit numeric string ID of the last row on the previous page. */
  id: string
  /** Sort direction encoded by the producing query (`'desc'` for legacy v0.1 cursors). */
  order: AuditListOrder
}

/** Input accepted by `encodeAuditCursor`. */
export interface EncodeAuditCursorInput {
  /** Canonical UTC ISO-8601 timestamp of the boundary row. */
  recordedAt: string
  /** Positive signed 64-bit numeric string ID of the boundary row. */
  id: string
  /** Sort direction of the producing query; defaults to `'desc'`. */
  order?: AuditListOrder
}

const UTC_ISO_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/
const POSITIVE_ID_PATTERN = /^[1-9]\d{0,18}$/
const MAX_SIGNED_BIGINT = 9_223_372_036_854_775_807n
const MAX_CURSOR_LENGTH = 256

function isCanonicalUtcTimestamp(value: string): boolean {
  if (!UTC_ISO_PATTERN.test(value)) return false
  const parsed = DateTime.fromISO(value, { zone: 'utc' })
  return (
    parsed.isValid && parsed.toISO({ includeOffset: true, suppressMilliseconds: false }) === value
  )
}

/** Encode a deterministic `(recordedAt, id, order)` keyset cursor as base64url JSON. */
export function encodeAuditCursor(cursor: EncodeAuditCursorInput): string {
  const order: AuditListOrder = cursor.order ?? 'desc'
  return Buffer.from(
    JSON.stringify({ r: cursor.recordedAt, i: cursor.id, o: order }),
    'utf8'
  ).toString('base64url')
}

/**
 * Decode and strictly validate an opaque keyset pagination cursor.
 *
 * Enforces canonical calendar UTC timestamps, signed 64-bit positive integer IDs, and sort order
 * (`'asc'` or `'desc'`, defaulting legacy two-field cursors to `'desc'`) so crafted cursors never
 * reach PostgreSQL `bigint` bounds or abort active transactions.
 *
 * @throws `E_AUDIT_INVALID_CURSOR` when the cursor is malformed or out of bounds.
 */
export function decodeAuditCursor(raw: string): DecodedAuditCursor {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_CURSOR_LENGTH) {
    throw new E_AUDIT_INVALID_CURSOR('Pagination cursor is empty or exceeds maximum length')
  }
  if (!/^[A-Za-z0-9_-]+$/.test(raw)) {
    throw new E_AUDIT_INVALID_CURSOR('Pagination cursor contains invalid base64url characters')
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'))
  } catch (error) {
    // Surface malformed cursor encodings as the package's typed cursor error.
    throw new E_AUDIT_INVALID_CURSOR('Pagination cursor could not be decoded', {
      cause: error,
    })
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new E_AUDIT_INVALID_CURSOR('Pagination cursor payload has an unexpected shape')
  }
  const keys = Object.keys(parsed)
  const hasOrderField = Object.hasOwn(parsed, 'o')
  const validKeyCount = hasOrderField ? keys.length === 3 : keys.length === 2
  if (!validKeyCount || !Object.hasOwn(parsed, 'r') || !Object.hasOwn(parsed, 'i')) {
    throw new E_AUDIT_INVALID_CURSOR('Pagination cursor payload has an unexpected shape')
  }
  const recordedAt = Reflect.get(parsed, 'r')
  const id = Reflect.get(parsed, 'i')
  const rawOrder = hasOrderField ? Reflect.get(parsed, 'o') : 'desc'
  if (typeof recordedAt !== 'string' || !isCanonicalUtcTimestamp(recordedAt)) {
    throw new E_AUDIT_INVALID_CURSOR('Pagination cursor timestamp is invalid')
  }
  if (typeof id !== 'string' || !POSITIVE_ID_PATTERN.test(id) || BigInt(id) > MAX_SIGNED_BIGINT) {
    throw new E_AUDIT_INVALID_CURSOR('Pagination cursor id is invalid')
  }
  if (rawOrder !== 'asc' && rawOrder !== 'desc') {
    throw new E_AUDIT_INVALID_CURSOR('Pagination cursor order is invalid')
  }
  return { recordedAt, id, order: rawOrder }
}
