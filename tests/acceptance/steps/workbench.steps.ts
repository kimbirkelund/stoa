import { expect, type Page } from '@playwright/test'
import { When, Then } from '../fixtures'

// Step definitions for the Workbench acceptance features
// (docs/features/workbench/acceptance/*.feature). Opening a workspace reuses the steps of
// workspaces.steps.ts and workspace-launcher.steps.ts.

const deckOf = (page: Page) => page.getByRole('group', { name: 'Sections' })

// Two placeholder sections and the add section (RWB-8, RWB-11).
const INITIAL_SECTIONS = 3

Then('the workbench shows its tabs and a section deck', async ({ shell }) => {
  const page = shell.window!
  await expect(page.getByTestId('tab-control')).toBeVisible()
  await expect(deckOf(page).getByRole('button', { name: 'Add placeholder' })).toBeVisible()
  await expect(deckOf(page).getByRole('region')).toHaveCount(INITIAL_SECTIONS)
})

Then('the workbench fills the window', async ({ shell }) => {
  const page = shell.window!
  await expect
    .poll(() =>
      page.evaluate(() => {
        const root = document.documentElement
        return [root.scrollWidth - window.innerWidth, root.scrollHeight - window.innerHeight]
      })
    )
    .toEqual([0, 0])
  // The panel's border lies between the deck and the window's edges.
  await expect
    .poll(() =>
      deckOf(page).evaluate((deck) => {
        const { left, right, bottom } = deck.getBoundingClientRect()
        return Math.max(
          Math.abs(left),
          Math.abs(window.innerWidth - right),
          Math.abs(window.innerHeight - bottom)
        )
      })
    )
    .toBeLessThanOrEqual(2)
})

Then('the first section has focus', async ({ shell }) => {
  await expect(deckOf(shell.window!).getByRole('region').first()).toBeFocused()
})

When('the user adds a section', async ({ shell }) => {
  await shell.window!.getByRole('button', { name: 'Add placeholder' }).click()
})

Then('the section deck has one more section', async ({ shell }) => {
  await expect(deckOf(shell.window!).getByRole('region')).toHaveCount(INITIAL_SECTIONS + 1)
})
