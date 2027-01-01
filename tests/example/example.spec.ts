import { expect, test } from '@playwright/test'
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'path'
import { removeEndpoints } from '../support/controlEndpoint'
import { launchApp } from '../support/launchApp'

/** The copy of the example plugin's project, with the built plugin in `dist/hello-plugin`. */
function exampleProject(): string {
  const directory = process.env['STOA_EXAMPLE_DIR']
  if (!directory) throw new Error('Run this with ./build.ps1 -DoTest -Kinds Example.')
  const project = realpathSync(directory)
  const way = relative(realpathSync(process.cwd()), project)
  if (!way.startsWith('..') && !isAbsolute(way)) {
    throw new Error(
      `${project} is in the repository, whose node_modules would hide what is missing.`
    )
  }
  return project
}

for (const [half, entry] of [
  ['backend', 'src/backend/index.ts'],
  ['frontend', 'src/frontend/index.tsx']
]) {
  test(`the source map ${half}.js.map names the example's files`, () => {
    const project = exampleProject()
    const map = join(project, 'dist/hello-plugin', `${half}.js.map`)
    const { sources } = JSON.parse(readFileSync(map, 'utf8')) as { sources: string[] }
    const own = sources
      .map((source) => resolve(dirname(map), source))
      .filter((source) => source.startsWith(join(project, 'src') + sep))
    expect(own).toContain(join(project, entry))
    expect(own.filter((source) => !existsSync(source))).toEqual([])
  })
}

test('the app runs the example plugin', async () => {
  const project = exampleProject()
  const userDataDir = mkdtempSync(join(tmpdir(), 'stoa-example-data-'))
  try {
    const app = await launchApp({ userDataDir }, ['--plugin-dir', join(project, 'dist')])
    try {
      const page = await app.firstWindow()
      await page.getByLabel('New workspace').fill('work')
      await page.getByRole('button', { name: 'Create' }).click()

      await page.getByRole('button', { name: 'Add hello', exact: true }).click()
      const content = page.locator('.hello-section')
      await expect(content).toHaveCSS('display', 'grid')

      await content.getByLabel('Name').fill('Ada')
      await content.getByRole('button', { name: 'Send' }).click()
      await expect(content.getByLabel('Answer')).toHaveText('Hello, Ada!')
      await expect(content.getByLabel('Event')).toHaveText('Greeted Ada')

      const logged = await app.evaluate(
        () => (globalThis as unknown as { loggedErrors: string[] }).loggedErrors
      )
      expect(logged).toEqual([])
    } finally {
      await app.close()
    }
  } finally {
    await removeEndpoints(userDataDir)
    // On Windows, a process that is still ending locks its files.
    rmSync(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 })
  }
})
