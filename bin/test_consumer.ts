/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { execFileSync, spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { cp, mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  suppliedCandidateArchive,
  verifyInstalledCandidate,
  writeConsumerEvidence,
} from './helpers/consumer_archive.ts'
import pg from 'pg'

type Profile = 'floor' | 'latest'
type DatabaseKind = 'sqlite' | 'pg'

interface RunCommandOptions {
  cwd: string
  env?: NodeJS.ProcessEnv
}

interface RunProfileOptions {
  archive: string
  archiveSha256: string
  tempRoot: string
  profile: Profile
  databases: DatabaseKind[]
  pgEnv: NodeJS.ProcessEnv
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const fixtureRoot = join(root, 'tests/fixtures/release_consumer')
const packageName = '@kevinjohn/adonisjs-audit-log'

function isProfile(value: string): value is Profile {
  return value === 'floor' || value === 'latest'
}

function isDatabaseKind(value: string): value is DatabaseKind {
  return value === 'sqlite' || value === 'pg'
}

// Safe: repository root package.json always defines version, packageManager, and peerDependencies.
const sourceManifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')) as {
  name: string
  version: string
  packageManager: string
  peerDependencies: Record<string, string>
}

function parseArguments(argv: string[]): { profiles: Profile[]; databases: DatabaseKind[] } {
  const usage = 'Usage: pnpm test:consumer [--profile=floor|latest|all] [--database=sqlite|pg|all]'
  const options = new Map<string, string>()
  for (const arg of argv) {
    const match = arg.match(/^--(profile|database)=(.+)$/)
    if (!match || options.has(match[1])) throw new Error(usage)
    options.set(match[1], match[2])
  }
  const profile = options.get('profile') ?? 'all'
  const database = options.get('database') ?? 'all'
  const profiles: Profile[] =
    profile === 'all' ? ['floor', 'latest'] : isProfile(profile) ? [profile] : []
  const databases: DatabaseKind[] =
    database === 'all' ? ['sqlite', 'pg'] : isDatabaseKind(database) ? [database] : []
  if (profiles.length === 0 || databases.length === 0) {
    throw new Error(usage)
  }
  return { profiles, databases }
}

function runChecked(command: string, args: string[], options: RunCommandOptions): string {
  const result = spawnSync(command, args, {
    cwd: options.cwd,
    env: options.env ?? process.env,
    encoding: 'utf8',
    timeout: 5 * 60_000,
  })
  if (result.error || result.status !== 0) {
    const detail = `${result.stdout ?? ''}\n${result.stderr ?? ''}`.trim().slice(-4000)
    throw new Error(
      `${command} ${args.join(' ')} failed (exit ${result.status ?? 'error'}): ${detail}`,
      { cause: result.error }
    )
  }
  return result.stdout
}

function cleanEnv(selected: DatabaseKind, pgEnv: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  // Safe: filtering entries of NodeJS.ProcessEnv yields a valid NodeJS.ProcessEnv object.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) =>
        !name.startsWith('PG') &&
        !name.startsWith('DB_') &&
        name !== 'NODE_OPTIONS' &&
        name !== 'NODE_PATH'
    )
  ) as NodeJS.ProcessEnv
  if (selected === 'pg') {
    return {
      ...env,
      DB_CLIENT: 'pg',
      DB_HOST: pgEnv.DB_HOST ?? '127.0.0.1',
      DB_PORT: pgEnv.DB_PORT ?? '55437',
      DB_USER: pgEnv.DB_USER ?? 'package_test',
      DB_PASSWORD: pgEnv.DB_PASSWORD ?? 'package_test',
      DB_DATABASE: pgEnv.DB_DATABASE ?? 'package_test',
      DB_SCHEMA: pgEnv.DB_SCHEMA,
    }
  }
  return { ...env, DB_CLIENT: 'better-sqlite3' }
}

async function withIsolatedPgSchema<T>(
  pgEnv: NodeJS.ProcessEnv,
  action: (env: NodeJS.ProcessEnv) => Promise<T>
): Promise<T> {
  const schema = `audit_consumer_${randomUUID().replaceAll('-', '')}`
  const client = new pg.Client({
    host: pgEnv.DB_HOST ?? '127.0.0.1',
    port: Number(pgEnv.DB_PORT ?? '55437'),
    user: pgEnv.DB_USER ?? 'package_test',
    password: pgEnv.DB_PASSWORD ?? 'package_test',
    database: pgEnv.DB_DATABASE ?? 'package_test',
    connectionTimeoutMillis: 10_000,
    statement_timeout: 15_000,
  })
  await client.connect()
  try {
    await client.query(`CREATE SCHEMA "${schema}"`)
    try {
      return await action({ ...pgEnv, DB_SCHEMA: schema })
    } finally {
      await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`)
    }
  } finally {
    await client.end()
  }
}

async function runProfile(options: RunProfileOptions) {
  const { archive, archiveSha256, tempRoot, profile, databases, pgEnv } = options
  const appRoot = join(tempRoot, profile)
  await mkdir(appRoot, { recursive: true })
  for (const file of ['package.json', 'tsconfig.json', 'pnpm-workspace.yaml', 'consumer.ts']) {
    await cp(join(fixtureRoot, file), join(appRoot, file))
  }

  const manifestPath = join(appRoot, 'package.json')
  // Safe: fixture package.json always defines dependencies and devDependencies records.
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as {
    packageManager?: string
    dependencies: Record<string, string>
    devDependencies: Record<string, string>
  }
  manifest.packageManager = sourceManifest.packageManager
  manifest.dependencies[packageName] = `file:${archive}`
  if (profile === 'floor') {
    manifest.dependencies['@adonisjs/core'] = '7.0.0'
    manifest.dependencies['@adonisjs/lucid'] = '22.0.0'
    manifest.dependencies.luxon = '3.4.4'
    manifest.devDependencies.typescript = '5.9.3'
  } else {
    manifest.dependencies['@adonisjs/core'] = '^7.0.0'
    manifest.dependencies['@adonisjs/lucid'] = '^22.0.0'
    manifest.dependencies.luxon = '^3.4.4'
    manifest.devDependencies.typescript = '^6.0.3'
  }
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)

  const installEnv = cleanEnv('sqlite')
  runChecked('pnpm', ['install', '--no-frozen-lockfile'], { cwd: appRoot, env: installEnv })
  const installedPath = await realpath(join(appRoot, 'node_modules', packageName))
  await verifyInstalledCandidate(
    { path: archive, sha256: archiveSha256, name: packageName, version: sourceManifest.version },
    installedPath
  )
  runChecked('pnpm', ['exec', 'tsc', '--noEmit'], { cwd: appRoot, env: installEnv })

  for (const dbKind of databases) {
    if (dbKind === 'sqlite') {
      const output = runChecked(process.execPath, ['--import=@poppinss/ts-exec', 'consumer.ts'], {
        cwd: appRoot,
        env: cleanEnv('sqlite'),
      })
      if (!output.includes('Packed consumer passed (better-sqlite3)')) {
        throw new Error(`Unexpected SQLite consumer output: ${output}`)
      }
      console.log(`Installed consumer passed (${profile}, sqlite)`)
      await writeConsumerEvidence(
        {
          path: archive,
          sha256: archiveSha256,
          name: packageName,
          version: sourceManifest.version,
        },
        profile,
        'sqlite'
      )
    } else {
      await withIsolatedPgSchema(pgEnv, async (scopedEnv) => {
        const output = runChecked(process.execPath, ['--import=@poppinss/ts-exec', 'consumer.ts'], {
          cwd: appRoot,
          env: cleanEnv('pg', scopedEnv),
        })
        if (!output.includes('Packed consumer passed (pg)')) {
          throw new Error(`Unexpected PostgreSQL consumer output: ${output}`)
        }
      })
      console.log(`Installed consumer passed (${profile}, pg)`)
      await writeConsumerEvidence(
        {
          path: archive,
          sha256: archiveSha256,
          name: packageName,
          version: sourceManifest.version,
        },
        profile,
        'pg'
      )
    }
  }
}

const { profiles, databases } = parseArguments(process.argv.slice(2))
const needsPg = databases.includes('pg')
const externalPg = process.env.CONSUMER_PG_EXTERNAL === '1'
const tempRoot = await mkdtemp(join(tmpdir(), 'audit-log-consumer-'))
let startedLocalPg = false

try {
  const supplied = await suppliedCandidateArchive(sourceManifest.name, sourceManifest.version)
  let archive: string
  let archiveSha256: string
  if (supplied) {
    archive = supplied.path
    archiveSha256 = supplied.sha256
  } else {
    runChecked('pnpm', ['build'], { cwd: root })
    const packDir = join(tempRoot, 'pack')
    await mkdir(packDir)
    runChecked('pnpm', ['pack', '--pack-destination', packDir], { cwd: root })
    const packEntries = await readdir(packDir)
    const archives = packEntries.filter((entry) => entry.endsWith('.tgz'))
    if (archives.length !== 1)
      throw new Error(`Expected one .tgz archive, found ${archives.length}`)
    archive = join(packDir, archives[0])
    archiveSha256 = createHash('sha256')
      .update(await readFile(archive))
      .digest('hex')
  }

  let pgEnv: NodeJS.ProcessEnv = process.env
  if (needsPg && !externalPg) {
    const port = process.env.DB_PORT ?? '55437'
    execFileSync('bash', ['bin/pg.sh', 'start'], {
      cwd: root,
      env: { ...process.env, DB_PORT: port },
      stdio: 'inherit',
    })
    startedLocalPg = true
    pgEnv = {
      DB_HOST: '127.0.0.1',
      DB_PORT: port,
      DB_USER: 'package_test',
      DB_PASSWORD: '',
      DB_DATABASE: 'package_test',
    }
  }

  for (const profile of profiles) {
    await runProfile({ archive, archiveSha256, tempRoot, profile, databases, pgEnv })
  }
} finally {
  if (startedLocalPg) {
    try {
      execFileSync('bash', ['bin/pg.sh', 'stop'], { cwd: root, stdio: 'inherit' })
    } catch {
      // Best-effort cleanup of local PostgreSQL cluster during teardown.
      process.exitCode = 1
    }
  }
  await rm(tempRoot, { recursive: true, force: true })
}
