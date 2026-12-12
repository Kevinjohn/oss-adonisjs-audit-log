/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { RuntimeException } from '@adonisjs/core/exceptions'
import app from '@adonisjs/core/services/app'
import type { AuditLog } from '../src/audit_log.ts'

/** The booted application's `AuditLog` singleton. */
let auditLog: AuditLog
if (app === undefined) {
  throw new RuntimeException('audit-log: services/main requires an AdonisJS application')
}
await app.booted(async () => {
  auditLog = await app.container.make('audit_log.manager')
})

export { auditLog as default }
