import { expect, type ElectronApplication } from '@playwright/test'
import { Given, When, Then, launchApp } from '../fixtures'

// Step definitions for the Shell acceptance features
// (docs/features/shell/acceptance/*.feature). Each Gherkin sentence maps to one
// definition here; they are reused across scenarios as more are added.

Given('the Stoa application is launched', async ({ shell }) => {
  shell.app = await launchApp(shell)
})

When('the main window opens', async ({ shell }) => {
  shell.window = await shell.app!.firstWindow()
})

Given('the Stoa application is launched with {string}', async ({ shell }, argument: string) => {
  shell.app = await launchApp(shell, [argument])
})

// As the user closes it, so that the app quits by its own path, if it does.
When('the main window is closed', async ({ shell }) => {
  // The answer is lost when the application is gone before it is sent.
  await shell
    .app!.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
    .catch(() => {})
})

// A denied request returns no window.
When('the page asks to open another window', async ({ shell }) => {
  expect(await shell.window!.evaluate(() => window.open('about:blank') === null)).toBe(true)
})

Then('the application has one window', async ({ shell }) => {
  expect(
    await shell.app!.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)
  ).toBe(1)
})

Then('the main window is visible', async ({ shell }) => {
  await expect
    .poll(() =>
      shell.app!.evaluate(
        ({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isVisible() ?? false
      )
    )
    .toBe(true)
})

// Recorded before the window is shown, by tests/support/record-position.cjs, as the operating system
// may then move it (RSH-3).
Then("the main window's position is {int}, {int}", async ({ shell }, x: number, y: number) => {
  await expect
    .poll(() =>
      shell.app!.evaluate(
        () => (globalThis as typeof globalThis & { placedAt?: number[] }).placedAt
      )
    )
    .toEqual([x, y])
})

// Recorded from before the app started, by tests/support/record-focus.cjs.
const focusAsked = (app: ElectronApplication): Promise<string[] | undefined> =>
  app.evaluate(() => (globalThis as typeof globalThis & { focusAsked?: string[] }).focusAsked)

Then('the application has asked for focus', async ({ shell }) => {
  expect(await focusAsked(shell.app!)).toContain('BrowserWindow.show')
})

Then('the application has not asked for focus', async ({ shell }) => {
  expect(await focusAsked(shell.app!)).toEqual([])
})

Then('the shell signals it has reached a ready state', async ({ shell }) => {
  await shell.window!.waitForSelector('[data-testid="shell-ready"]')
})
