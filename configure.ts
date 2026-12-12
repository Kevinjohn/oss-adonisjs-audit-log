/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { readdir } from 'node:fs/promises'
import type Configure from '@adonisjs/core/commands/configure'
import { stubsRoot } from './stubs/main.ts'

const PACKAGE_NAME = '@kevinjohn/adonisjs-audit-log'
const MIGRATION_SUFFIX = '_create_audit_events_table.ts'

function isEnoentError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && Reflect.get(error, 'code') === 'ENOENT'
}

async function hasExistingAuditMigration(migrationsDir: string): Promise<boolean> {
  try {
    const entries = await readdir(migrationsDir)
    return entries.some((entry) => entry.endsWith(MIGRATION_SUFFIX))
  } catch (error) {
    // A missing migrations directory simply means no audit migration exists yet.
    if (isEnoentError(error)) return false
    throw error
  }
}

/**
 * Configure an AdonisJS 7 application for `@kevinjohn/adonisjs-audit-log`.
 *
 * Publishes `config/audit_log.ts`, publishes the `audit_events` migration if not already present,
 * and registers the provider and Ace commands in `adonisrc.ts`. Safe to run twice.
 */
export async function configure(command: Configure): Promise<void> {
  const codemods = await command.createCodemods()

  await codemods.makeUsingStub(stubsRoot, 'config/audit_log.stub', {})

  const migrationsDir = command.app.migrationsPath()
  if (!(await hasExistingAuditMigration(migrationsDir))) {
    const migrationFile = `${Date.now()}${MIGRATION_SUFFIX}`
    await codemods.makeUsingStub(stubsRoot, 'make/migration/create_audit_events_table.stub', {
      migrationFile,
    })
  }

  await codemods.updateRcFile((rcFile) => {
    rcFile.addProvider(`${PACKAGE_NAME}/audit_log_provider`)
    rcFile.addCommand(`${PACKAGE_NAME}/commands`)
  })
}
