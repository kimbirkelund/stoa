import { _electron as electron, expect, test as base } from '@playwright/test'
import type { ChildProcess } from 'child_process'
import { mkdtempSync, readdirSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { basename, isAbsolute, join, relative } from 'path'
import { removeEndpoints } from '../support/controlEndpoint'
import { isolatedEnv } from '../support/isolatedEnv'
import { commonAppArgs } from '../support/runCli'
import { enterLine, enterTerminal, inTwoParts, screenRows, SLOW } from '../support/terminalScreen'
import { endLauncher, endProcessesWith, runLauncher, type LauncherResult } from './launcher'

/** The executable in electron-builder's output directory, whose child is named after the platform. */
function packagedExecutable(): string {
  const directory = process.env['STOA_PACKAGED_DIR']
  if (!directory) throw new Error('Run this with ./build.ps1 -DoTest -Kinds Packaged.')
  const way = relative(process.cwd(), directory)
  if (!way.startsWith('..') && !isAbsolute(way)) {
    throw new Error(
      `${directory} is in the repository, whose node_modules would hide what is missing.`
    )
  }
  const [unpacked, executable] = {
    darwin: [/^mac/, 'Stoa.app/Contents/MacOS/Stoa'] as const,
    win32: [/^win.*unpacked$/, 'Stoa.exe'] as const
  }[process.platform as string] ?? [/^linux.*unpacked$/, 'stoa']
  const child = readdirSync(directory).find((name) => unpacked.test(name))
  if (!child) throw new Error(`There is no packaged app in ${directory}.`)
  return join(directory, child, executable)
}

interface Installed {
  /** A new directory for the files of the client and of the app; its name is in no other process. */
  directory: string
  /** Runs the launcher with the arguments. What it runs keeps its files in `directory`. */
  stoa: (...args: string[]) => Promise<LauncherResult>
}

// A fixture, because its end also runs when the test has timed out.
const test = base.extend<{ installed: Installed }>({
  installed: async ({}, use) => {
    const directory = mkdtempSync(join(tmpdir(), 'stoa packaged launcher '))
    const launchers: ChildProcess[] = []
    try {
      await use({
        directory,
        stoa: (...args) =>
          runLauncher(packagedExecutable(), directory, args, (child) => launchers.push(child))
      })
    } finally {
      try {
        // The launchers first, so that none starts an app after the search for them.
        launchers.forEach(endLauncher)
        endProcessesWith(basename(directory))
      } finally {
        await removeEndpoints(directory)
        rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 })
      }
    }
  }
})

/** The JSON value that a call printed, after a check of its exit code. */
function jsonOf({ code, stdout, stderr }: LauncherResult, expectedCode = 0): unknown {
  expect(code, `${stdout}\n${stderr}`).toBe(expectedCode)
  return JSON.parse(stdout)
}

test('the packaged app runs a command in a terminal section', async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), 'stoa-packaged-data-'))
  try {
    const app = await electron.launch({
      executablePath: packagedExecutable(),
      args: [`--user-data-dir=${userDataDir}`],
      env: isolatedEnv(userDataDir)
    })
    try {
      expect(await app.evaluate(({ app }) => app.isPackaged)).toBe(true)
      const page = await app.firstWindow()
      await page.getByLabel('New workspace').fill('work')
      await page.getByRole('button', { name: 'Create' }).click()

      await expect(page.getByRole('button', { name: 'Add placeholder' })).toBeVisible()
      await page.getByRole('button', { name: 'Add terminal' }).click()
      await enterTerminal(page)
      await enterLine(page, `Write-Output (${inTwoParts('stoa-packaged')})`)
      await expect.poll(() => screenRows(page), SLOW).toContain('stoa-packaged')

      // RPL-60. Compared in the shell, as the path can be longer than a row of the terminal.
      const bin = join(await app.evaluate(() => process.resourcesPath), 'bin')
      const quoted = `'${bin.replaceAll("'", "''")}'`
      await enterLine(
        page,
        `Write-Output ('stoa-in-bin=' + ((Split-Path (Get-Command stoa).Source) -eq ${quoted}))`
      )
      await expect.poll(() => screenRows(page), SLOW).toContain('stoa-in-bin=True')
    } finally {
      await app.close()
    }
  } finally {
    await removeEndpoints(userDataDir)
    // On Windows, a process that is still ending locks its files.
    rmSync(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 })
  }
})

// RCL-35, RCL-36
test('the launcher runs the client and exits with its code', async ({ installed: { stoa } }) => {
  const list = await stoa('workspaces', 'list', '--json')
  expect(jsonOf(list)).toEqual([])
  // On macOS, NODE_OPTIONS would not fail the client but log an error.
  if (process.platform === 'darwin') expect(list.stderr).toBe('')

  const unknown = await stoa('run', 'layout.get', '-w', 'unknown', '--json')
  expect(jsonOf(unknown, 4)).toMatchObject({ error: { code: 'unknown-workspace' } })
})

// RCL-36
test('the launcher opens, uses and closes a workspace', async ({
  installed: { directory, stoa }
}) => {
  const closed = { name: 'work', state: 'closed' }
  expect(jsonOf(await stoa('workspaces', 'create', 'work', '--json'))).toEqual(closed)

  const appArgs = commonAppArgs(directory, { background: false })
  const open = await stoa('workspaces', 'open', 'work', '--background', '--json', '--', ...appArgs)
  expect(jsonOf(open)).toEqual({ name: 'work', state: 'open', pid: expect.any(Number) })

  const layout = jsonOf(await stoa('run', 'layout.get', '-w', 'work', '--json'))
  expect(layout).toMatchObject({ type: 'tabs' })

  expect(jsonOf(await stoa('workspaces', 'close', 'work', '--json'))).toEqual(closed)
})
