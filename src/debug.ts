/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { debuglog } from 'node:util'

/** Diagnostic logger enabled via `NODE_DEBUG=audit-log:core`. */
export const auditLogDebug = debuglog('audit-log:core')
