import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, waitFor, within, type UserEventObject } from 'storybook/test'
import { Workbench } from './Workbench'

type Canvas = Parameters<NonNullable<Story['play']>>[0]['canvas']

const meta = {
  title: 'Controls/Workbench',
  component: Workbench,
  parameters: {
    a11y: {
      test: 'error',
      config: {
        // The tab control's close and add buttons sit inside its tablists by design.
        rules: [{ id: 'aria-required-children', enabled: false }]
      }
    }
  },
  decorators: [
    (Story) => (
      <div style={{ width: 900, height: 400 }}>
        <Story />
      </div>
    )
  ]
} satisfies Meta<typeof Workbench>

export default meta
type Story = StoryObj<typeof meta>

const tabNames = (canvas: Canvas, row: 'Projects' | 'Tabs'): (string | null)[] =>
  within(canvas.getByRole('tablist', { name: row }))
    .queryAllByRole('tab')
    .map((tab) => tab.textContent)

const selectedTab = (canvas: Canvas, row: 'Projects' | 'Tabs'): string | null | undefined =>
  within(canvas.getByRole('tablist', { name: row })).queryByRole('tab', { selected: true })
    ?.textContent

const sectionTitles = (canvas: Canvas): (string | null | undefined)[] =>
  Array.from(
    canvas.getByRole('group', { name: 'Sections' }).querySelectorAll('.section-deck__title'),
    (title) => title.textContent
  )

const click = async (
  userEvent: UserEventObject,
  canvas: Canvas,
  role: 'button' | 'tab',
  name: string
): Promise<void> => userEvent.click(canvas.getByRole(role, { name }))

const removeSection = async (
  userEvent: UserEventObject,
  canvas: Canvas,
  title: string
): Promise<void> =>
  userEvent.click(
    within(canvas.getByRole('region', { name: title })).getByRole('button', {
      name: 'Remove section'
    })
  )

// RWB-1, RWB-8, RWB-11 — one tab per row and two sections before the add section, filling the parent.
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(tabNames(canvas, 'Projects')).toEqual(['Project 1'])
    await expect(tabNames(canvas, 'Tabs')).toEqual(['Tab 2'])
    await expect(sectionTitles(canvas)).toEqual(['Section 3', 'Section 4', 'Add'])
    const root = canvas.getByTestId('workbench')
    const tabs = canvas.getByTestId('tab-control')
    const deck = canvas.getByRole('group', { name: 'Sections' })
    await expect(root.getBoundingClientRect().height).toBe(400)
    await expect(tabs.getBoundingClientRect().height).toBe(400)
    await expect(deck.getBoundingClientRect().height).toBeGreaterThan(250)
  }
}

// RWB-9 — a new section goes in before the add section, takes focus and is revealed.
export const AddsSection: Story = {
  play: async ({ canvas, userEvent }) => {
    await click(userEvent, canvas, 'button', 'Add section')
    await waitFor(() =>
      expect(sectionTitles(canvas)).toEqual(['Section 3', 'Section 4', 'Section 5', 'Add'])
    )
    const added = canvas.getByRole('region', { name: 'Section 5' })
    await waitFor(() => expect(added).toHaveFocus())
    const deck = canvas.getByRole('group', { name: 'Sections' })
    await waitFor(() =>
      expect(added.getBoundingClientRect().right).toBeLessThanOrEqual(
        deck.getBoundingClientRect().right + 1
      )
    )
  }
}

// RWB-10 — removing the focused section focuses the next one, else the previous one; the add
// section stays, and takes focus, when no other is left.
export const RemovesSections: Story = {
  play: async ({ canvas, userEvent }) => {
    const expectRegionFocused = (name: string): Promise<void> =>
      waitFor(() => expect(canvas.getByRole('region', { name })).toHaveFocus())
    await click(userEvent, canvas, 'button', 'Add section')
    await removeSection(userEvent, canvas, 'Section 3')
    await waitFor(() => expect(sectionTitles(canvas)).toEqual(['Section 4', 'Section 5', 'Add']))
    await expectRegionFocused('Section 4')
    await removeSection(userEvent, canvas, 'Section 5')
    await waitFor(() => expect(sectionTitles(canvas)).toEqual(['Section 4', 'Add']))
    await expectRegionFocused('Section 4')
    await removeSection(userEvent, canvas, 'Section 4')
    await waitFor(() => expect(sectionTitles(canvas)).toEqual(['Add']))
    await expectRegionFocused('Add')
    await click(userEvent, canvas, 'button', 'Add section')
    await waitFor(() => expect(sectionTitles(canvas)).toEqual(['Section 6', 'Add']))
  }
}

// RWB-7 — pinned state, width and focused section are kept per inner tab across a tab switch. The
// add section has no state, so its pin toggle does nothing.
export const KeepsSectionState: Story = {
  play: async ({ canvas, userEvent }) => {
    const button = (name: string): HTMLElement => canvas.getByRole('button', { name })
    const handle = (): HTMLElement => canvas.getByRole('separator', { name: 'Resize Section 3' })
    await click(userEvent, canvas, 'button', 'Pin Section 3')
    await waitFor(() => expect(button('Pin Section 3')).toHaveAttribute('aria-pressed', 'true'))
    handle().focus()
    await userEvent.keyboard('{ArrowRight}')
    await waitFor(() => expect(handle()).toHaveAttribute('aria-valuenow', '336'))
    await click(userEvent, canvas, 'button', 'Pin Add')
    await expect(button('Pin Add')).toHaveAttribute('aria-pressed', 'false')
    canvas.getByRole('region', { name: 'Section 4' }).focus()
    await click(userEvent, canvas, 'button', 'Add tab to Tabs')
    await waitFor(() => expect(sectionTitles(canvas)).toEqual(['Add']))
    await click(userEvent, canvas, 'tab', 'Tab 2')
    await waitFor(() => expect(sectionTitles(canvas)).toEqual(['Section 3', 'Section 4', 'Add']))
    await expect(button('Pin Section 3')).toHaveAttribute('aria-pressed', 'true')
    await expect(handle()).toHaveAttribute('aria-valuenow', '336')
    await expect(canvas.getByRole('region', { name: 'Section 4' })).toHaveAttribute('tabindex', '0')
  }
}

// RWB-2 — an added tab is selected, on either row.
export const AddsTabs: Story = {
  play: async ({ canvas, userEvent }) => {
    await click(userEvent, canvas, 'button', 'Add tab to Tabs')
    await waitFor(() => expect(selectedTab(canvas, 'Tabs')).toBe('Tab 5'))
    await expect(sectionTitles(canvas)).toEqual(['Add'])
    await click(userEvent, canvas, 'button', 'Add tab to Projects')
    await waitFor(() => expect(selectedTab(canvas, 'Projects')).toBe('Project 6'))
    await expect(tabNames(canvas, 'Tabs')).toEqual(['Tab 7'])
    await expect(selectedTab(canvas, 'Tabs')).toBe('Tab 7')
  }
}

// RWB-3 — a closed tab leaves its row; the selection moves only when it was the selected one.
export const ClosesTabs: Story = {
  play: async ({ canvas, userEvent }) => {
    await click(userEvent, canvas, 'button', 'Add tab to Tabs')
    await click(userEvent, canvas, 'button', 'Close Tab 2')
    await waitFor(() => expect(tabNames(canvas, 'Tabs')).toEqual(['Tab 5']))
    await expect(selectedTab(canvas, 'Tabs')).toBe('Tab 5')
    await click(userEvent, canvas, 'button', 'Add tab to Projects')
    await click(userEvent, canvas, 'button', 'Close Project 6')
    await waitFor(() => expect(tabNames(canvas, 'Projects')).toEqual(['Project 1']))
    await expect(selectedTab(canvas, 'Projects')).toBe('Project 1')
  }
}

// RWB-4 — without an inner tab the panel shows the hint, and the add buttons still work.
export const ClosesAllTabs: Story = {
  play: async ({ canvas, userEvent }) => {
    await click(userEvent, canvas, 'button', 'Close Tab 2')
    await waitFor(() => expect(canvas.getByText(/No tab selected/)).toBeVisible())
    await expect(canvas.queryByRole('group', { name: 'Sections' })).toBeNull()
    await click(userEvent, canvas, 'button', 'Close Project 1')
    await waitFor(() => expect(canvas.queryAllByRole('tab')).toEqual([]))
    await expect(canvas.getByText(/No tab selected/)).toBeVisible()
    await click(userEvent, canvas, 'button', 'Add tab to Projects')
    await waitFor(() => expect(sectionTitles(canvas)).toEqual(['Add']))
  }
}

// RWB-6 — a moved tab stays selected, on either row. Ctrl+h and Ctrl+j move towards the start.
export const ReordersTabs: Story = {
  play: async ({ canvas, userEvent }) => {
    await click(userEvent, canvas, 'button', 'Add tab to Tabs')
    canvas.getByRole('tabpanel').focus()
    await userEvent.keyboard('{Control>}j{/Control}')
    await waitFor(() => expect(tabNames(canvas, 'Tabs')).toEqual(['Tab 5', 'Tab 2']))
    await expect(selectedTab(canvas, 'Tabs')).toBe('Tab 5')
    await click(userEvent, canvas, 'button', 'Add tab to Projects')
    canvas.getByRole('tabpanel').focus()
    await userEvent.keyboard('{Control>}h{/Control}')
    await waitFor(() => expect(tabNames(canvas, 'Projects')).toEqual(['Project 6', 'Project 1']))
    await expect(selectedTab(canvas, 'Projects')).toBe('Project 6')
  }
}

// RWB-5, RWB-7 — each inner tab has its own sections, and each outer tab comes back to its inner tab.
export const SectionsPerInnerTab: Story = {
  play: async ({ canvas, userEvent }) => {
    await click(userEvent, canvas, 'button', 'Add tab to Tabs')
    await click(userEvent, canvas, 'button', 'Add section')
    await waitFor(() => expect(sectionTitles(canvas)).toEqual(['Section 6', 'Add']))
    await click(userEvent, canvas, 'tab', 'Tab 2')
    await waitFor(() => expect(sectionTitles(canvas)).toEqual(['Section 3', 'Section 4', 'Add']))
    await click(userEvent, canvas, 'tab', 'Tab 5')
    await waitFor(() => expect(sectionTitles(canvas)).toEqual(['Section 6', 'Add']))
    await click(userEvent, canvas, 'button', 'Add tab to Projects')
    await click(userEvent, canvas, 'tab', 'Project 1')
    await waitFor(() => expect(selectedTab(canvas, 'Tabs')).toBe('Tab 5'))
    await expect(sectionTitles(canvas)).toEqual(['Section 6', 'Add'])
  }
}

// RWB-12 — the shown tab has focus: on first show, and after every way of changing tab, wherever
// focus was, so that the key chords work at once.
export const OwnsFocus: Story = {
  play: async ({ canvas, userEvent }) => {
    const expectRegionFocused = (name: string): Promise<void> =>
      waitFor(() => expect(canvas.getByRole('region', { name })).toHaveFocus())
    await expectRegionFocused('Section 3')
    await userEvent.keyboard('l')
    await expectRegionFocused('Section 4')
    await click(userEvent, canvas, 'button', 'Add tab to Tabs')
    await expectRegionFocused('Add')
    // By key, with focus in the deck that goes away; twice, so the second needs focus after the first.
    await userEvent.keyboard('{Shift>}J{/Shift}')
    await waitFor(() => expect(selectedTab(canvas, 'Tabs')).toBe('Tab 2'))
    await expectRegionFocused('Section 4')
    await userEvent.keyboard('{Shift>}K{/Shift}')
    await waitFor(() => expect(selectedTab(canvas, 'Tabs')).toBe('Tab 5'))
    await expectRegionFocused('Add')
    // By pointer, with focus nowhere.
    ;(document.activeElement as HTMLElement).blur()
    await click(userEvent, canvas, 'tab', 'Tab 2')
    await expectRegionFocused('Section 4')
    await click(userEvent, canvas, 'button', 'Add tab to Projects')
    await expectRegionFocused('Add')
    await click(userEvent, canvas, 'button', 'Close Project 6')
    await expectRegionFocused('Section 4')
    // Without an inner tab the panel takes it.
    await click(userEvent, canvas, 'button', 'Close Tab 2')
    await expectRegionFocused('Add')
    await click(userEvent, canvas, 'button', 'Close Tab 5')
    await waitFor(() => expect(canvas.getByRole('tabpanel')).toHaveFocus())
  }
}
