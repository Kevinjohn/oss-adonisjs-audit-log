/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { InvalidArgumentsException } from '@adonisjs/core/exceptions'
import { DateTime } from 'luxon'
import type { AuditLogConfigInput, ResolvedAuditLogConfig } from './types.ts'

/** SQL identifier format accepted for configured table names. */
export const SQL_IDENTIFIER = /^[a-z_][a-z0-9_]{0,62}$/

/** Default database table name for audit events. */
export const AUDIT_EVENTS_TABLE = 'audit_events'

/**
 * Validate and freeze the configuration exported from `config/audit_log.ts`.
 *
 * @throws `InvalidArgumentsException` when any option is outside its supported bounds.
 *
 * @example
 * ```ts
 * import { defineConfig } from '@kevinjohn/adonisjs-audit-log'
 *
 * export default defineConfig({
 *   tableName: 'audit_events',
 *   defaultRetentionDays: 90,
 * })
 * ```
 */
export function defineConfig(input: AuditLogConfigInput = {}): ResolvedAuditLogConfig {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new InvalidArgumentsException('audit-log: config/audit_log.ts options must be an object')
  }

  const connection = input.connection
  if (connection !== undefined && (typeof connection !== 'string' || connection.trim() === '')) {
    throw new InvalidArgumentsException(
      'audit-log: config.connection must be a non-empty string when provided'
    )
  }

  const tableName = input.tableName ?? AUDIT_EVENTS_TABLE
  if (typeof tableName !== 'string' || !SQL_IDENTIFIER.test(tableName)) {
    throw new InvalidArgumentsException(
      'audit-log: config.tableName must match /^[a-z_][a-z0-9_]{0,62}$/'
    )
  }

  const rawRedactKeys = input.redactKeys ?? []
  if (!Array.isArray(rawRedactKeys)) {
    throw new InvalidArgumentsException('audit-log: config.redactKeys must be an array of strings')
  }
  const redactKeys: string[] = []
  for (const key of rawRedactKeys) {
    if (typeof key !== 'string' || key.trim() === '') {
      throw new InvalidArgumentsException(
        'audit-log: config.redactKeys entries must be non-empty strings'
      )
    }
    redactKeys.push(key.trim().toLowerCase())
  }

  if (input.redact !== undefined && typeof input.redact !== 'function') {
    throw new InvalidArgumentsException('audit-log: config.redact must be a function when provided')
  }

  const maxMetadataDepth = input.maxMetadataDepth ?? 5
  if (!Number.isInteger(maxMetadataDepth) || maxMetadataDepth < 1 || maxMetadataDepth > 10) {
    throw new InvalidArgumentsException(
      'audit-log: config.maxMetadataDepth must be an integer between 1 and 10'
    )
  }

  const maxMetadataBytes = input.maxMetadataBytes ?? 16_384
  if (!Number.isInteger(maxMetadataBytes) || maxMetadataBytes < 256 || maxMetadataBytes > 65_536) {
    throw new InvalidArgumentsException(
      'audit-log: config.maxMetadataBytes must be an integer between 256 and 65536'
    )
  }

  const defaultRetentionDays = input.defaultRetentionDays ?? 90
  if (
    !Number.isInteger(defaultRetentionDays) ||
    defaultRetentionDays < 1 ||
    defaultRetentionDays > 3650
  ) {
    throw new InvalidArgumentsException(
      'audit-log: config.defaultRetentionDays must be an integer between 1 and 3650'
    )
  }

  const clock = input.clock ?? (() => DateTime.utc())
  if (typeof clock !== 'function') {
    throw new InvalidArgumentsException('audit-log: config.clock must be a function when provided')
  }

  return Object.freeze({
    brand: 'audit_log_config' as const,
    connection: connection?.trim(),
    tableName,
    redactKeys: Object.freeze(redactKeys),
    redact: input.redact,
    maxMetadataDepth,
    maxMetadataBytes,
    defaultRetentionDays,
    clock,
  })
}

/** Check whether an unknown value is a validated config produced by `defineConfig`. */
export function isResolvedAuditLogConfig(value: unknown): value is ResolvedAuditLogConfig {
  return (
    typeof value === 'object' &&
    value !== null &&
    Reflect.get(value, 'brand') === 'audit_log_config'
  )
}
