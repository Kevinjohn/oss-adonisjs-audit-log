/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { Exception } from '@adonisjs/core/exceptions'

/**
 * Thrown when an audit event fails validation (invalid action, actor, source, timestamp, or
 * non-plain metadata) before any SQL is executed.
 */
export class AuditInvalidEventException extends Exception {
  static code = 'E_AUDIT_INVALID_EVENT'
  static status = 400
  static message = 'Audit event is invalid'

  constructor(detail?: string, options?: { cause?: unknown }) {
    super(detail ?? AuditInvalidEventException.message, options)
  }
}

/** Thrown when serialized, redacted audit metadata exceeds `maxMetadataBytes`. */
export class AuditMetadataTooLargeException extends Exception {
  static code = 'E_AUDIT_METADATA_TOO_LARGE'
  static status = 400
  static message = 'Audit event metadata exceeds the configured byte limit'

  /** Actual UTF-8 byte length of the serialized metadata. */
  readonly actualBytes: number
  /** Configured maximum UTF-8 byte length. */
  readonly maxBytes: number

  constructor(actualBytes: number, maxBytes: number) {
    super(`Audit event metadata is ${actualBytes} bytes, exceeding the ${maxBytes}-byte limit`)
    this.actualBytes = actualBytes
    this.maxBytes = maxBytes
  }
}

/** Thrown when a pagination cursor passed to `AuditLog.list` is malformed. */
export class AuditInvalidCursorException extends Exception {
  static code = 'E_AUDIT_INVALID_CURSOR'
  static status = 400
  static message = 'Audit log pagination cursor is invalid'

  constructor(detail?: string, options?: { cause?: unknown }) {
    super(detail ?? AuditInvalidCursorException.message, options)
  }
}

/** Thrown when `AuditLog` is invoked against a Lucid dialect other than SQLite or PostgreSQL. */
export class AuditUnsupportedDialectException extends Exception {
  static code = 'E_AUDIT_UNSUPPORTED_DIALECT'
  static status = 500
  static message = 'Audit log only supports better-sqlite3 and PostgreSQL dialects'

  /** The unsupported Lucid dialect name reported by the connection. */
  readonly dialect: string

  constructor(dialect: string) {
    super(`Audit log does not support database dialect "${dialect}"`)
    this.dialect = dialect
  }
}

/** Exception code alias for `AuditInvalidEventException`. */
export const E_AUDIT_INVALID_EVENT = AuditInvalidEventException
/** Exception code alias for `AuditMetadataTooLargeException`. */
export const E_AUDIT_METADATA_TOO_LARGE = AuditMetadataTooLargeException
/** Exception code alias for `AuditInvalidCursorException`. */
export const E_AUDIT_INVALID_CURSOR = AuditInvalidCursorException
/** Exception code alias for `AuditUnsupportedDialectException`. */
export const E_AUDIT_UNSUPPORTED_DIALECT = AuditUnsupportedDialectException
