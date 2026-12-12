/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { InvalidArgumentsException } from '@adonisjs/core/exceptions'
import type { ApplicationService } from '@adonisjs/core/types'
import { AuditLog } from '../src/audit_log.ts'
import { isResolvedAuditLogConfig } from '../src/define_config.ts'

/**
 * Binds the `AuditLog` singleton configured by `config/audit_log.ts`, attaches Lucid at boot,
 * and detaches cleanly on application shutdown.
 */
export default class AuditLogProvider {
  #instance: AuditLog | undefined

  constructor(protected app: ApplicationService) {}

  /** Register `audit_log.manager` and `AuditLog` as lazy singletons. */
  register(): void {
    this.app.container.singleton('audit_log.manager', async (resolver) => {
      const config = this.app.config.get<unknown>('audit_log')
      if (!isResolvedAuditLogConfig(config)) {
        throw new InvalidArgumentsException(
          'audit-log: config/audit_log.ts must export the result of defineConfig()'
        )
      }
      const db = await resolver.make('lucid.db')
      const manager = new AuditLog(config, db)
      this.#instance = manager
      return manager
    })

    this.app.container.singleton(AuditLog, async (resolver) => {
      return resolver.make('audit_log.manager')
    })
  }

  /** Eagerly resolve the singleton at boot so missing or invalid config fails early. */
  async boot(): Promise<void> {
    await this.app.container.make('audit_log.manager')
  }

  /** Detach the Lucid reference on shutdown so tests can reboot cleanly. */
  shutdown(): void {
    this.#instance?.detach()
    this.#instance = undefined
  }
}

declare module '@adonisjs/core/types' {
  export interface ContainerBindings {
    'audit_log.manager': AuditLog
  }
}
