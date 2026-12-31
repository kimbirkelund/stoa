import { expect, type Page } from '@playwright/test'
import type { TabsNode } from '../../../src/shared/layoutTypes/tabs'
import type { SectionsNode } from '../../../src/shared/layoutTypes/sections'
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

Then('the section deck has two more sections', async ({ shell }) => {
  await expect(deckOf(shell.window!).getByRole('region')).toHaveCount(INITIAL_SECTIONS + 2)
})

When('the window is reloaded', async ({ shell }) => {
  await shell.window!.reload()
})

Then('the added section has focus', async ({ shell }) => {
  // The last one is the add section.
  await expect(deckOf(shell.window!).getByRole('region').nth(-2)).toBeFocused()
})

const secondRowOf = (page: Page) => page.getByRole('tablist', { name: 'Tabs' })

When('the user adds a tab to the second row', async ({ shell }) => {
  await shell.window!.getByRole('button', { name: 'Add tab to Tabs' }).click()
})

Then('the second row has two tabs and the added one is selected', async ({ shell }) => {
  const tabs = secondRowOf(shell.window!).getByRole('tab')
  await expect(tabs).toHaveCount(2)
  await expect(tabs.last()).toHaveAttribute('aria-selected', 'true')
})

// The app has one window and no other way to change the layout, so this stands in for another sender.
When('the layout is changed from outside the window', async ({ shell }) => {
  // From then on the window hears of changes.
  await expect(secondRowOf(shell.window!).getByRole('tab')).toBeVisible()
  await shell.app!.evaluate(({ ipcMain }) => {
    const rename = { node: 'tabs-1', op: 'rename', args: { child: 'sections-2', title: 'Renamed' } }
    ipcMain.emit('layout:apply', { sender: { id: -1 } }, rename, 1)
  })
})

Then('the window shows the change', async ({ shell }) => {
  await expect(secondRowOf(shell.window!).getByRole('tab', { name: 'Renamed' })).toBeVisible()
})

const firstPinOf = (page: Page) =>
  deckOf(page).getByRole('region').first().getByRole('button', { name: /^Pin / })

When('the user pins the first section', async ({ shell }) => {
  // An answer of the main process arrives in a task of its own; React renders a click in a microtask.
  shell.pinnedAtOnce = await firstPinOf(shell.window!).evaluate(async (button: HTMLElement) => {
    button.click()
    for (let i = 0; i < 20; i++) await Promise.resolve()
    return button.getAttribute('aria-pressed')
  })
})

Then('it shows as pinned before the main process has answered', ({ shell }) => {
  expect(shell.pinnedAtOnce).toBe('true')
})

Then('it is still pinned once the main process has answered', async ({ shell }) => {
  const page = shell.window!
  await expect
    .poll(async () => {
      const { root } = await page.evaluate(() => window.stoa.layout.get())
      const inner = (root as TabsNode).tabs[0].node as TabsNode
      return (inner.tabs[0].node as SectionsNode).sections[0].pinned
    })
    .toBe(true)
  await expect(firstPinOf(page)).toHaveAttribute('aria-pressed', 'true')
})
