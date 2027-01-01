import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { checkApiReports, compareReports, writeApiReports } from './api-reports.mjs'

describe('compareReports', () => {
  const generated = { backend: 'a\nb\n', shared: 'c\n' }

  it('finds nothing when the reports are the same, whatever their line endings', () => {
    expect(compareReports(generated, { backend: 'a\r\nb\r\n', shared: 'c\n' })).toEqual([])
  })

  it.each([
    ['a report that differs', { backend: 'a\n', shared: 'c\n' }, /"backend" is out of date/],
    ['a missing report', { backend: 'a\nb\n' }, /"shared" is missing/],
    ['a report of no entry', { ...generated, old: 'd\n' }, /"old" .* no longer exists/]
  ])('names the entry of %s', (_what, committed, message) => {
    expect(compareReports(generated, committed)).toEqual([expect.stringMatching(message)])
  })

  it('finds every problem', () => {
    expect(compareReports(generated, { old: 'd\n' })).toHaveLength(3)
  })
})

describe('the API reports', () => {
  let directory
  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'stoa-api-reports-'))
  })
  afterEach(() => rmSync(directory, { recursive: true, force: true }))

  it('are written for each entry, in place of what is there, and checked', () => {
    const reports = join(directory, 'api')
    mkdirSync(reports)
    writeFileSync(join(reports, 'old.api.md'), '')
    writeFileSync(join(reports, 'notes.md'), '')

    writeApiReports(reports)

    expect(readdirSync(reports).sort()).toEqual([
      'backend.api.md',
      'frontend.api.md',
      'notes.md',
      'react.api.md',
      'shared.api.md',
      'testing.api.md'
    ])
    const shared = join(reports, 'shared.api.md')
    expect(readFileSync(shared, 'utf8')).toContain('function parseManifest(data: unknown)')
    expect(checkApiReports(reports)).toEqual([])

    writeFileSync(shared, readFileSync(shared, 'utf8').replace('data: unknown', 'data: string'))
    expect(checkApiReports(reports)).toEqual([expect.stringContaining('"shared"')])
  }, 60_000)

  it('are all missing when their directory is, and checking does not make it', () => {
    const reports = join(directory, 'api')
    expect(checkApiReports(reports)).toHaveLength(5)
    expect(existsSync(reports)).toBe(false)
  }, 60_000)
})
