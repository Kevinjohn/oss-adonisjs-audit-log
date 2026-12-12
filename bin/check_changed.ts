/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { spawnSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const staticOnly = process.argv.includes('--static')

const steps: Array<{ label: string; args: string[] }> = [
  { label: 'format:check', args: ['format:check'] },
  { label: 'lint', args: ['lint'] },
  { label: 'typecheck', args: ['typecheck'] },
]

if (!staticOnly) {
  steps.push(
    { label: 'test', args: ['test'] },
    { label: 'test:built-exports', args: ['test:built-exports'] },
    { label: 'docs:build', args: ['docs:build'] }
  )
}

for (const step of steps) {
  console.log(`\n==> pnpm ${step.args.join(' ')}`)
  const result = spawnSync('pnpm', step.args, { cwd: root, stdio: 'inherit' })
  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}
