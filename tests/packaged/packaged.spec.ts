import { _electron as electron, expect, test } from '@playwright/test'
import { mkdtempSync, readdirSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { isAbsolute, join, relative } from 'path'
import { removeEndpoints } from '../support/controlEndpoint'
import { isolatedEnv } from '../support/isolatedEnv'
import { enterLine, enterTerminal, inTwoParts, screenRows, SLOW } from '../support/terminalScreen'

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
    } finally {
      await app.close()
    }
  } finally {
    await removeEndpoints(userDataDir)
    // On Windows, a process that is still ending locks its files.
    rmSync(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 })
  }
})
