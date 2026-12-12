/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { InvalidArgumentsException } from '@adonisjs/core/exceptions'
import type { BaseSchema } from '@adonisjs/lucid/schema'
import { AUDIT_EVENTS_TABLE } from './define_config.ts'
import type { CreateAuditEventsTableOptions } from './types.ts'

const SQL_IDENTIFIER = /^[a-z_][a-z0-9_]{0,62}$/

/**
 * Create the v1 `audit_events` table and all indexes required for timeline reads, tenant/actor/subject
 * filtering, batched retention pruning, and idempotent `operation_id` retries on SQLite and
 * PostgreSQL 16.
 *
 * Zero foreign keys are added by design so deleting a user or scope never cascades away historical
 * audit entries.
 *
 * @example
 * ```ts
 * import { BaseSchema } from '@adonisjs/lucid/schema'
 * import { AUDIT_EVENTS_TABLE, createAuditEventsTableV1 } from '@kevinjohn/adonisjs-audit-log'
 *
 * export default class extends BaseSchema {
 *   protected tableName = AUDIT_EVENTS_TABLE
 *
 *   async up() {
 *     createAuditEventsTableV1(this.schema, {
 *       tableName: this.tableName,
 *       dialect: this.db.dialect.name,
 *     })
 *   }
 *
 *   async down() {
 *     this.schema.dropTable(this.tableName)
 *   }
 * }
 * ```
 */
export function createAuditEventsTableV1(
  schema: BaseSchema['schema'],
  options: CreateAuditEventsTableOptions = {}
): void {
  const tableName = options.tableName ?? AUDIT_EVENTS_TABLE
  if (typeof tableName !== 'string' || !SQL_IDENTIFIER.test(tableName)) {
    throw new InvalidArgumentsException('audit-log: tableName must match /^[a-z_][a-z0-9_]{0,62}$/')
  }

  const isPostgres = options.dialect === 'postgres'

  schema.createTable(tableName, (table) => {
    table.bigIncrements('id')
    if (isPostgres) {
      table.specificType('recorded_at', 'text collate "C"').notNullable()
      table.specificType('action', 'text collate "C"').notNullable()
    } else {
      table.text('recorded_at').notNullable()
      table.text('action').notNullable()
    }
    table.text('outcome').notNullable()
    table.text('source').notNullable()
    table.text('operation_id').nullable()
    table.text('request_id').nullable()
    table.text('actor_kind').notNullable()
    table.text('actor_id').nullable()
    table.text('actor_incarnation').nullable()
    table.text('effective_actor_id').nullable()
    table.text('effective_actor_incarnation').nullable()
    table.text('masquerade_mode_id').nullable()
    table.text('masquerade_access').nullable()
    table.text('scope_type').nullable()
    table.text('scope_id').nullable()
    table.text('subject_type').nullable()
    table.text('subject_id').nullable()
    table.jsonb('metadata').notNullable()

    table.index(['recorded_at', 'id'], `${tableName}_timeline_idx`)
    table.index(['scope_type', 'scope_id', 'recorded_at', 'id'], `${tableName}_scope_idx`)
    table.index(['actor_id', 'recorded_at', 'id'], `${tableName}_actor_idx`)
    table.index(['effective_actor_id', 'recorded_at', 'id'], `${tableName}_effective_actor_idx`)
    table.index(['subject_type', 'subject_id', 'recorded_at', 'id'], `${tableName}_subject_idx`)
    table.index(['action', 'recorded_at', 'id'], `${tableName}_action_idx`)
  })

  // Partial unique index makes retries with the same (source, operation_id, action) idempotent
  // while permitting unlimited events without an operation_id.
  schema.raw(
    `CREATE UNIQUE INDEX "${tableName}_operation_unique" ON "${tableName}" ("source", "operation_id", "action") WHERE "operation_id" IS NOT NULL`
  )
}
