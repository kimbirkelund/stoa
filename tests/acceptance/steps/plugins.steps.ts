import { expect, type Page } from '@playwright/test'
import { execFileSync } from 'child_process'
import { cpSync } from 'fs'
import { join } from 'path'
import { Given, When, Then, launchApp, type ShellWorld } from '../fixtures'

// Step definitions for the Plugins acceptance features
// (docs/features/plugins/acceptance/*.feature).

const FIXTURES = join(process.cwd(), 'tests/acceptance/fixtures')

/** Where the scenario has a plugin, in a plugins directory of its own. */
const pluginDir = (world: ShellWorld, name: string): string =>
  join(world.userDataDir, `plugins-with-${name}`, name)

const addButton = (page: Page, label: string) =>
  page.getByRole('button', { name: `Add ${label}`, exact: true })

const echoSection = (page: Page) =>
  page.getByRole('region').filter({ has: page.locator('.echo-section') })

Given('a plugins directory holding the echo plugin', ({ shell }) => {
  // As a third party builds a plugin: with the build command, from the command line, and from a directory
  // outside this repository, where nothing that the plugin does not declare can be found.
  const source = join(shell.userDataDir, 'echo-plugin-source')
  cpSync(join(FIXTURES, 'echo-plugin'), source, { recursive: true })
  const script = join(process.cwd(), 'platform/tools/build-plugin.mjs')
  execFileSync(process.execPath, [script, source, pluginDir(shell, 'echo')])
})

Given('a plugins directory holding a plugin with an invalid manifest', ({ shell }) => {
  cpSync(join(FIXTURES, 'invalid-plugin'), pluginDir(shell, 'invalid'), { recursive: true })
})

Given(
  'the Stoa application is launched with both plugins directories and workspace {string}',
  async ({ shell }, name: string) => {
    // The invalid plugin comes first, so that it could stop the other.
    shell.app = await launchApp(shell, [
      '--plugin-dir',
      join(pluginDir(shell, 'invalid'), '..'),
      `--plugin-dir=${join(pluginDir(shell, 'echo'), '..')}`,
      `--workspace=${name}`
    ])
    shell.window = await shell.app.firstWindow()
  }
)

When('the user adds an echo section', async ({ shell }) => {
  await addButton(shell.window!, 'echo').click()
})

When('the user sends {string} from the echo section', async ({ shell }, text: string) => {
  const section = echoSection(shell.window!)
  await section.getByLabel('Text').fill(text)
  await section.getByRole('button', { name: 'Send' }).click()
})

Then(/^the user can add an? (\w+) section$/, async ({ shell }, label: string) => {
  await expect(addButton(shell.window!, label)).toBeVisible()
})

// Only after a step that saw another plugin's button: all of them appear at once.
Then('the user cannot add a section of the invalid plugin', async ({ shell }) => {
  await expect(addButton(shell.window!, 'invalid')).toHaveCount(0)
})

Then('the application has logged the directory of the invalid plugin', async ({ shell }) => {
  const logged = await shell.app!.evaluate(
    () => (globalThis as unknown as { loggedErrors: string[] }).loggedErrors
  )
  // The only error, so nothing else was skipped.
  expect(logged).toEqual([expect.stringContaining(pluginDir(shell, 'invalid'))])
  expect(logged[0]).toContain('"name"')
})

Then('the echo section has the style of its stylesheet', async ({ shell }) => {
  await expect(echoSection(shell.window!).locator('.echo-section')).toHaveCSS('display', 'grid')
})

Then('the echo section shows the answer {string}', async ({ shell }, text: string) => {
  await expect(echoSection(shell.window!).getByLabel('Answer')).toHaveText(text)
})

Then('the echo section shows the event {string}', async ({ shell }, text: string) => {
  await expect(echoSection(shell.window!).getByLabel('Event')).toHaveText(text)
})

// A variable of the outer environment, which shows that the application got that environment.
const OUTER_MARKER = 'STOA_TEST_OUTER'

Given('the Stoa application is launched from a terminal of another Stoa', async ({ shell }) => {
  shell.app = await launchApp(shell, [], {
    STOA_WORKSPACE: 'outer',
    STOA_NODE: 'terminal-outer',
    [OUTER_MARKER]: 'yes'
  })
})

Then(
  "the application's environment has neither STOA_WORKSPACE nor STOA_NODE",
  async ({ shell }) => {
    const names = await shell.app!.evaluate(() => Object.keys(process.env))
    expect(names).toContain(OUTER_MARKER)
    expect(names).not.toContain('STOA_WORKSPACE')
    expect(names).not.toContain('STOA_NODE')
  }
)
