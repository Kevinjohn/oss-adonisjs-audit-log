/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import type { AuditLog } from '../audit_log.ts'
import type { AuditLogFakeHandle } from '../types.ts'

/**
 * Helper for installing and restoring an in-memory audit capture scope on an `AuditLog` instance
 * during application tests.
 *
 * @example
 * ```ts
 * import { AuditLogFakes } from '@kevinjohn/adonisjs-audit-log/testing'
 * import auditLog from '@kevinjohn/adonisjs-audit-log/services/main'
 *
 * using fake = AuditLogFakes.install(auditLog)
 * // ...exercise controller or service...
 * console.log(fake.events.length)
 * ```
 */
export class AuditLogFakes {
  /**
   * Install an in-memory fake on the given `AuditLog` instance.
   *
   * @example
   * ```ts
   * import { AuditLogFakes } from '@kevinjohn/adonisjs-audit-log/testing'
   *
   * using fake = AuditLogFakes.install(auditLog)
   * ```
   */
  static install(auditLog: AuditLog): AuditLogFakeHandle {
    return auditLog.fake()
  }

  /**
   * Restore normal database persistence on the given `AuditLog` instance.
   *
   * @example
   * ```ts
   * import { AuditLogFakes } from '@kevinjohn/adonisjs-audit-log/testing'
   *
   * AuditLogFakes.restore(auditLog)
   * ```
   */
  static restore(auditLog: AuditLog): void {
    auditLog.restore()
  }
}
