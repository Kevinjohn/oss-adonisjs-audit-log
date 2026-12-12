/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { access, readdir, readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const docsDir = join(root, 'docs')

async function listMarkdown(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true })
  const files: string[] = []
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue
    const full = join(directory, entry.name)
    if (entry.isDirectory()) {
      files.push(...(await listMarkdown(full)))
    } else if (entry.name.endsWith('.md')) {
      files.push(full)
    }
  }
  return files
}

await access(join(docsDir, 'reference/api/index.md'))
await access(join(docsDir, '.vitepress/dist/index.html'))

const files = [join(root, 'README.md'), ...(await listMarkdown(docsDir))]
const missing: string[] = []
const linkPattern = /\[[^\]]+\]\(([^)#]+)(?:#[^)]+)?\)/g

for (const file of files) {
  const content = await readFile(file, 'utf8')
  for (const match of content.matchAll(linkPattern)) {
    const target = match[1].trim()
    if (
      target === '' ||
      target.startsWith('http://') ||
      target.startsWith('https://') ||
      target.startsWith('mailto:') ||
      target.startsWith('/')
    ) {
      continue
    }
    const resolved = resolve(dirname(file), target)
    try {
      await access(resolved)
    } catch {
      // Collect every broken relative documentation link to report together.
      missing.push(`${file}: broken link -> ${target}`)
    }
  }
}

if (missing.length > 0) {
  console.error(missing.join('\n'))
  process.exit(1)
}

console.log(`docs:check passed (${files.length} Markdown files verified)`)
