/** A file changed since the merge-base. Deleted files select checks but are never passed to tools. */
export interface ChangedFile {
  path: string
  deleted: boolean
}

/** One `pnpm` command run by `pnpm check:changed`. */
export interface ChangedCheckStep {
  label: string
  command: string[]
  /** Report the number of tests the step executed. */
  countsTests?: boolean
  /** Fail when the step executes no tests: its file filter is wrong. */
  requiresTests?: boolean
}

export interface SkippedCheckStep {
  label: string
  skip: string
}

export type PlannedCheckStep = ChangedCheckStep | SkippedCheckStep

const dependencyFiles = ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml']
// Formatter configuration (and package.json, which pins Prettier) can change any file's format.
const formatterInputs = [
  /^\.prettierrc/,
  /^prettier\.config\./,
  /^\.prettierignore$/,
  /^\.editorconfig$/,
  /^package\.json$/,
  /^pnpm-lock\.yaml$/,
]

// Match the documentation workflow inputs, including repository-wide Markdown links.
const docsInputs = [
  'index.ts',
  'configure.ts',
  'bin/docs_check.ts',
  'typedoc.json',
  'tsconfig.json',
  '.github/workflows/docs.yml',
  ...dependencyFiles,
]
const isDocsInput = (path: string) =>
  path.endsWith('.md') ||
  docsInputs.includes(path) ||
  /^(commands|docs|patches|providers|services|src|stubs)\//.test(path)

const isSpec = (path: string) => /^tests\/.+\.spec\.ts$/.test(path)
// These specs register tests only against a fresh build, through `pnpm test:built-exports`.
const isBuiltExportSpec = (path: string) => /^tests\/package_(exports|files)\.spec\.ts$/.test(path)
const isTypeScript = (path: string) => /\.[cm]?tsx?$/.test(path)
const isEslintIgnored = (path: string) => /^tmp\//.test(path)
const isLintable = (path: string) =>
  (/\.[cm]?[jt]sx?$/.test(path) && !isEslintIgnored(path)) || dependencyFiles.includes(path)

/** Files that cannot change the built package. */
function isOutsidePackage(path: string): boolean {
  return /^(tests|docs|\.github|user-stories)\//.test(path) || /^[^/]+\.md$/.test(path)
}

/** One step the files may select; `reason` is the skip line when they do not. */
interface CheckStepInput {
  when: boolean
  reason: string
  label: string
  command: string[]
  options?: Omit<ChangedCheckStep, 'label' | 'command'>
}

export interface PlanOptions {
  /** Leave out whole suites and builds so one shared run can cover them for a batch. */
  static?: boolean
}

/** Map the changed files to the repository scripts that check them. */
export function planChangedChecks(
  changes: ChangedFile[],
  { static: staticOnly = false }: PlanOptions = {}
): PlannedCheckStep[] {
  const paths = changes.map((change) => change.path)
  const present = changes.filter((change) => !change.deleted).map((change) => change.path)
  const formattable = present.filter((path) => path !== 'pnpm-lock.yaml')
  const specs = present.filter((path) => isSpec(path) && !isBuiltExportSpec(path))
  const shouldRunFullSuite = present.filter(isSpec).length < changes.length
  const builtExportsChanged = paths.some(isBuiltExportSpec)
  const docsChanged = paths.some(isDocsInput)
  const packageChanged = paths.some((path) => !isOutsidePackage(path))
  const formatAll = paths.some((path) => formatterInputs.some((input) => input.test(path)))

  const buildCheckStep = ({
    when,
    reason,
    label,
    command,
    options = {},
  }: CheckStepInput): PlannedCheckStep =>
    when ? { label, command, ...options } : { label, skip: reason }
  // Under --static, report selected whole suites and builds as skipped.
  const buildSuiteStep = (input: CheckStepInput): PlannedCheckStep =>
    input.when && staticOnly
      ? { label: input.label, skip: `--static leaves out ${input.command.join(' ')}` }
      : buildCheckStep(input)
  const specsOnly = buildCheckStep({
    when: specs.length > 0,
    reason: changes.length > 0 ? 'no test files changed' : 'no files changed',
    label: 'tests',
    command: ['pnpm', 'quick:test', ...specs.map((path) => `--files=${path}`)],
    options: { countsTests: true, requiresTests: true },
  })

  return [
    formatAll
      ? { label: 'format', command: ['pnpm', 'format:check'] }
      : buildCheckStep({
          when: formattable.length > 0,
          reason: 'no changed files to format',
          label: 'format',
          command: [
            'pnpm',
            'exec',
            'prettier',
            '--check',
            '--ignore-unknown',
            '--no-error-on-unmatched-pattern',
            '--',
            ...formattable,
          ],
        }),
    // The repository's own lint script carries the zero-warning limit for every caller.
    buildCheckStep({
      when: paths.some(isLintable),
      reason: 'no lintable files changed',
      label: 'lint',
      command: ['pnpm', 'lint'],
    }),
    buildCheckStep({
      when: paths.some(
        (path) =>
          (isTypeScript(path) && !isEslintIgnored(path)) ||
          path === 'tsconfig.json' ||
          dependencyFiles.includes(path)
      ),
      reason: 'no TypeScript or type configuration changed',
      label: 'typecheck',
      command: ['pnpm', 'typecheck'],
    }),
    buildSuiteStep({
      when: docsChanged,
      reason: 'no documentation inputs changed',
      label: 'docs build',
      command: ['pnpm', 'docs:build'],
    }),
    // `docs:check` reads the site that `docs:build` generates.
    buildSuiteStep({
      when: docsChanged,
      reason: 'no documentation inputs changed',
      label: 'docs check',
      command: ['pnpm', 'docs:check'],
    }),
    ...(!shouldRunFullSuite
      ? [specsOnly]
      : staticOnly
        ? [{ label: 'test suite', skip: '--static leaves out pnpm quick:test' }, specsOnly]
        : [
            {
              label: 'tests',
              command: ['pnpm', 'quick:test'],
              countsTests: true,
              requiresTests: true,
            },
          ]),
    buildSuiteStep({
      when: packageChanged || builtExportsChanged,
      reason: 'no package source changed',
      label: 'build',
      command: ['pnpm', 'build'],
    }),
    buildSuiteStep({
      when: packageChanged || builtExportsChanged,
      reason: 'no package source changed',
      label: 'built exports',
      command: ['pnpm', 'test:built-exports'],
      options: { countsTests: true, requiresTests: true },
    }),
  ]
}

/** Count the tests a Japa run executed from its summary line; 0 when none ran. */
export function countExecutedTests(output: string): number {
  // eslint-disable-next-line no-control-regex
  const summary = output.replace(/\u001b\[[0-9;]*m/g, '').match(/^\s*Tests\s+(.+)$/m)?.[1] ?? ''
  return [...summary.matchAll(/(\d+) (passed|failed|regression)/g)].reduce(
    (total, match) => total + Number(match[1]),
    0
  )
}
/** Bounded diagnostic tail, with test markers collected independently of retained output. */
export class CheckOutput {
  private tail = ''
  private readonly partial = { stdout: '', stderr: '' }
  private readonly oversized = { stdout: false, stderr: false }
  private count: number | undefined

  append(text: string, stream?: 'stdout' | 'stderr'): void {
    // Diagnostics retain at most 256 Ki characters, even if a child emits one enormous line.
    this.tail = (this.tail + text).slice(-256 * 1024)
    if (!stream) return
    const lines = text.split('\n')
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (!this.oversized[stream]) {
        if (this.partial[stream].length + line.length <= 16 * 1024) {
          this.partial[stream] += line
        } else {
          this.partial[stream] = ''
          this.oversized[stream] = true
        }
      }
      if (i < lines.length - 1) {
        if (!this.oversized[stream]) this.capture(this.partial[stream])
        this.partial[stream] = ''
        this.oversized[stream] = false
      }
    }
  }

  private capture(line: string): void {
    if (this.count === undefined && countExecutedTests(line) > 0) {
      this.count = countExecutedTests(line)
    }
  }

  finish(): { output: string; testCount: number } {
    for (const stream of ['stdout', 'stderr'] as const) {
      if (!this.oversized[stream]) this.capture(this.partial[stream])
    }
    return { output: this.tail, testCount: this.count ?? 0 }
  }
}
