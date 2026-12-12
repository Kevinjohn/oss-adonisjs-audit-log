/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { BaseCommand, flags } from '@adonisjs/core/ace'

/**
 * `node ace audit-log:prune [--older-than-days=<n>] [--batch-size=<n>] [--max-batches=<n>]
 * [--no-receipt] [--json]`: prune audit rows older than the retention window in bounded batches.
 */
export default class AuditLogPrune extends BaseCommand {
  static commandName = 'audit-log:prune'
  static description = 'Prune audit log events older than the retention window in bounded batches'
  static options = { startApp: true }

  @flags.number({ description: 'Delete rows older than this many days (defaults to config)' })
  declare olderThanDays?: number

  @flags.number({ description: 'Maximum rows deleted per batch (default 1000)' })
  declare batchSize?: number

  @flags.number({ description: 'Maximum batches to execute in one run (default 100)' })
  declare maxBatches?: number

  @flags.boolean({
    description: 'Record an audit_log.pruned summary receipt after deleting rows',
    default: true,
  })
  declare receipt: boolean

  @flags.boolean({ description: 'Print the prune summary as JSON', default: false })
  declare json: boolean

  async run(): Promise<void> {
    const auditLog = await this.app.container.make('audit_log.manager')
    const result = await auditLog.prune({
      olderThanDays: this.olderThanDays,
      batchSize: this.batchSize,
      maxBatches: this.maxBatches,
      recordReceipt: this.receipt,
      actor: { kind: 'operator' },
    })

    if (this.json) {
      this.logger.log(JSON.stringify(result))
      return
    }

    const moreNote = result.reachedBatchLimit ? ' (batch limit reached; run again to continue)' : ''
    const receiptNote = result.receiptId ? ` [receipt #${result.receiptId}]` : ''
    this.logger.success(
      `Pruned ${result.deletedCount} audit events across ${result.batches} batch(es) before ${result.cutoff}${moreNote}${receiptNote}`
    )
  }
}
