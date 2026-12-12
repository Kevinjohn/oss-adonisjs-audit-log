/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { E_AUDIT_INVALID_EVENT, E_AUDIT_METADATA_TOO_LARGE } from './errors.ts'
import type { AuditJsonValue, AuditMetadata, AuditRedactCallback } from './types.ts'

/** Default sensitive key substrings scrubbed recursively from metadata. */
export const DEFAULT_REDACTED_KEYS: readonly string[] = Object.freeze([
  'password',
  'passwd',
  'passphrase',
  'secret',
  'token',
  'proof',
  'cookie',
  'authorization',
  'apikey',
  'api_key',
  'privatekey',
  'private_key',
  'credential',
  'recoverycode',
  'recovery_code',
  'sessionid',
  'session_id',
  'csrf',
])

const REDACTED_MARKER = '[REDACTED]'

function normalizeKeyForMatch(key: string): string {
  return key.toLowerCase().replace(/[-_\s]+/g, '')
}

const NORMALIZED_DEFAULT_KEYS: readonly string[] = Object.freeze(
  Array.from(new Set(DEFAULT_REDACTED_KEYS.map((key) => normalizeKeyForMatch(key))))
)

/** Options governing metadata validation, redaction, and serialization. */
export interface PrepareMetadataOptions {
  /** Additional lower-cased sensitive key substrings. */
  redactKeys: readonly string[]
  /** Optional custom redaction transform applied after built-in scrubbing. */
  redact?: AuditRedactCallback
  /** Maximum nesting depth allowed. */
  maxDepth: number
  /** Maximum UTF-8 byte length of the serialized JSON string. */
  maxBytes: number
}

/** Validated, redacted metadata plus its pre-serialized JSON representation. */
export interface PreparedMetadata {
  /** Safe plain JSON object. */
  value: AuditMetadata
  /** Serialized UTF-8 JSON string bounded by `maxBytes`. */
  json: string
}

interface SanitizeContext {
  depth: number
  seen: Set<object>
  normalizedExtraKeys: readonly string[]
  maxDepth: number
  path: string
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function isSensitiveKey(key: string, normalizedExtraKeys: readonly string[]): boolean {
  const normalized = normalizeKeyForMatch(key)
  for (const needle of NORMALIZED_DEFAULT_KEYS) {
    if (normalized.includes(needle)) return true
  }
  for (const needle of normalizedExtraKeys) {
    if (needle.length > 0 && normalized.includes(needle)) return true
  }
  return false
}

function sanitizeValue(value: unknown, context: SanitizeContext): AuditJsonValue {
  const { depth, seen, normalizedExtraKeys, maxDepth, path } = context
  if (value === null || typeof value === 'boolean' || typeof value === 'string') {
    return value
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new E_AUDIT_INVALID_EVENT(`Metadata value at "${path}" must be a finite number`)
    }
    return value
  }
  if (typeof value !== 'object') {
    throw new E_AUDIT_INVALID_EVENT(
      `Metadata value at "${path}" has unsupported type "${typeof value}"`
    )
  }
  if (depth > maxDepth) {
    throw new E_AUDIT_INVALID_EVENT(
      `Metadata exceeds maximum nesting depth of ${maxDepth} at "${path}"`
    )
  }
  if (seen.has(value)) {
    throw new E_AUDIT_INVALID_EVENT(`Metadata contains a circular reference at "${path}"`)
  }
  seen.add(value)
  try {
    if (Array.isArray(value)) {
      const items: AuditJsonValue[] = []
      for (const [index, entry] of value.entries()) {
        items.push(
          sanitizeValue(entry, {
            depth: depth + 1,
            seen,
            normalizedExtraKeys,
            maxDepth,
            path: `${path}[${index}]`,
          })
        )
      }
      return items
    }
    if (!isPlainRecord(value)) {
      throw new E_AUDIT_INVALID_EVENT(
        `Metadata value at "${path}" must be a plain object, array, or JSON primitive`
      )
    }
    const output: Record<string, AuditJsonValue> = {}
    for (const [key, entry] of Object.entries(value)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        throw new E_AUDIT_INVALID_EVENT(`Metadata key "${key}" is forbidden`)
      }
      if (entry === undefined) continue
      const entryPath = path ? `${path}.${key}` : key
      if (isSensitiveKey(key, normalizedExtraKeys)) {
        output[key] = REDACTED_MARKER
      } else {
        output[key] = sanitizeValue(entry, {
          depth: depth + 1,
          seen,
          normalizedExtraKeys,
          maxDepth,
          path: entryPath,
        })
      }
    }
    return output
  } finally {
    seen.delete(value)
  }
}

/**
 * Validate, recursively redact, and UTF-8 size-check audit event metadata synchronously before any
 * database statement runs.
 *
 * @throws `E_AUDIT_INVALID_EVENT` when metadata contains non-plain values, cycles, or exceeds `maxDepth`.
 * @throws `E_AUDIT_METADATA_TOO_LARGE` when serialized metadata exceeds `maxBytes`.
 */
export function prepareAuditMetadata(
  input: Record<string, unknown> | undefined,
  options: PrepareMetadataOptions
): PreparedMetadata {
  if (input === undefined) {
    return { value: {}, json: '{}' }
  }
  if (!isPlainRecord(input)) {
    throw new E_AUDIT_INVALID_EVENT('Audit event metadata must be a plain object')
  }
  const normalizedExtraKeys = options.redactKeys.map((key) => normalizeKeyForMatch(key))
  // Safe: sanitizeValue on a verified plain record always produces a plain AuditMetadata object.
  let sanitized = sanitizeValue(input, {
    depth: 1,
    seen: new Set<object>(),
    normalizedExtraKeys,
    maxDepth: options.maxDepth,
    path: '',
  }) as AuditMetadata
  if (options.redact) {
    const transformed = options.redact(sanitized)
    if (!isPlainRecord(transformed)) {
      throw new E_AUDIT_INVALID_EVENT('Custom metadata redactor must return a plain object')
    }
    // Safe: transformed passed isPlainRecord before recursive sanitization.
    sanitized = sanitizeValue(transformed, {
      depth: 1,
      seen: new Set<object>(),
      normalizedExtraKeys,
      maxDepth: options.maxDepth,
      path: '',
    }) as AuditMetadata
  }
  const json = JSON.stringify(sanitized)
  const byteLength = Buffer.byteLength(json, 'utf8')
  if (byteLength > options.maxBytes) {
    throw new E_AUDIT_METADATA_TOO_LARGE(byteLength, options.maxBytes)
  }
  return { value: sanitized, json }
}
