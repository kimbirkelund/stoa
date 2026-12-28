// Checks the committed reports of the public API of `@stoa/plugin-api`, platform/api/<entry>.api.md,
// against the source, and fails when one is stale:
//
//   node scripts/api-reports.mjs [--fix]
//
// `--fix` rewrites them instead.
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { parseArgs } from 'node:util'
import { rollUpDeclarations } from './pack-plugin-api.mjs'

const SUFFIX = '.api.md'

/** Checks the reports in `directory`. Returns a message for each one that is not as it should be. */
export function checkApiReports(directory) {
  return compareReports(generateReports(), readReports(directory))
}

/** Writes the reports to `directory`, and removes those of entries that no longer exist. */
export function writeApiReports(directory) {
  const generated = generateReports()
  mkdirSync(directory, { recursive: true })
  for (const entry of Object.keys(readReports(directory))) {
    if (!(entry in generated)) rmSync(join(directory, entry + SUFFIX))
  }
  for (const [entry, report] of Object.entries(generated)) {
    writeFileSync(join(directory, entry + SUFFIX), report)
  }
}

/** Compares reports by the name of their entry. Returns a message for each difference. */
export function compareReports(generated, committed) {
  // A checkout on Windows can have changed the line endings.
  const normalize = (report) => report.replaceAll('\r\n', '\n')
  return [
    ...Object.keys(generated).flatMap((entry) => {
      if (!(entry in committed)) return [`The API report of "${entry}" is missing.`]
      if (normalize(generated[entry]) === normalize(committed[entry])) return []
      return [`The API report of "${entry}" is out of date.`]
    }),
    ...Object.keys(committed)
      .filter((entry) => !(entry in generated))
      .map((entry) => `The API report of "${entry}" is for an entry that no longer exists.`)
  ]
}

function generateReports() {
  const work = mkdtempSync(join(tmpdir(), 'stoa-api-reports-'))
  try {
    const reports = join(work, 'reports')
    rollUpDeclarations(join(work, 'declarations'), { reportDir: reports })
    return readReports(reports)
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

/** The content of the reports in `directory`, by the name of their entry. */
function readReports(directory) {
  if (!existsSync(directory)) return {}
  return Object.fromEntries(
    readdirSync(directory)
      .filter((name) => name.endsWith(SUFFIX))
      .map((name) => [name.slice(0, -SUFFIX.length), readFileSync(join(directory, name), 'utf8')])
  )
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { fix: { type: 'boolean' } } })
  const directory = fileURLToPath(new URL('../platform/api', import.meta.url))
  if (values.fix) {
    writeApiReports(directory)
  } else {
    const problems = checkApiReports(directory)
    if (problems.length > 0) {
      process.stderr.write(
        `${problems.join('\n')}\nRun ./build.ps1 -DoLint -Fix to rewrite the reports.\n`
      )
      process.exitCode = 1
    }
  }
}
