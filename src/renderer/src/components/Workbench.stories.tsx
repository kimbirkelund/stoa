import { StrictMode, useState, type JSX } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, waitFor, within, type UserEventObject } from 'storybook/test'
import type { SectionType } from '@stoa/plugin-api/renderer'
import { activateBuiltinPlugins } from '../builtinPlugins'
import { terminalSectionType } from '../sections/terminalSectionType'
import { fakeTerminalApi } from '../terminal/fakeTerminalApi'
import { element, pressKey, screenLines } from '../terminal/storyHelpers'
import { Workbench } from './Workbench'

// No plugin here has a main half to talk to.
const builtinSectionTypes = activateBuiltinPlugins({
  invoke: () => Promise.reject(new Error('No main process')),
  send: () => {},
  on: () => () => {}
})

type Canvas = Parameters<NonNullable<Story['play']>>[0]['canvas']

const meta = {
  title: 'Controls/Workbench',
  component: Workbench,
  args: { sectionTypes: builtinSectionTypes },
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
    for (const name of ['Section 3', 'Section 4']) {
      const section = within(canvas.getByRole('region', { name }))
      await expect(section.getByText('Placeholder content')).toBeVisible()
    }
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
    await click(userEvent, canvas, 'button', 'Add placeholder')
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
    await click(userEvent, canvas, 'button', 'Add placeholder')
    await removeSection(userEvent, canvas, 'Section 3')
    await waitFor(() => expect(sectionTitles(canvas)).toEqual(['Section 4', 'Section 5', 'Add']))
    await expectRegionFocused('Section 4')
    await removeSection(userEvent, canvas, 'Section 5')
    await waitFor(() => expect(sectionTitles(canvas)).toEqual(['Section 4', 'Add']))
    await expectRegionFocused('Section 4')
    await removeSection(userEvent, canvas, 'Section 4')
    await waitFor(() => expect(sectionTitles(canvas)).toEqual(['Add']))
    await expectRegionFocused('Add')
    await click(userEvent, canvas, 'button', 'Add placeholder')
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
    await click(userEvent, canvas, 'button', 'Add placeholder')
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

// Leaves room for two more sections without overlap: a spine that is still fading in when a story ends
// fails the contrast check.
const removeInitialSections = async (userEvent: UserEventObject, canvas: Canvas): Promise<void> => {
  await removeSection(userEvent, canvas, 'Section 3')
  await removeSection(userEvent, canvas, 'Section 4')
  await waitFor(() => expect(sectionTitles(canvas)).toEqual(['Add']))
}

/**
 * A section type that records what happens to its content. Each content shows its own number. Made
 * without React, since content may use anything (RPL-7).
 */
function recordingType(id = 'recording') {
  const created: string[] = []
  /** Every call on every content, as `attach section-5 content 1`. */
  const calls: string[] = []
  const containers = new Map<string, HTMLElement>()
  const disposed: string[] = []
  const type: SectionType = {
    id,
    label: id,
    defaultWidth: 300,
    minWidth: 240,
    create: (sectionId, { remove }) => {
      const name = `${sectionId} content ${created.length + 1}`
      created.push(name)
      const text = document.createElement('p')
      text.textContent = name
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = 'Remove section'
      button.addEventListener('click', remove)
      return {
        attach: (container) => {
          if (!container.isConnected) throw new Error('The container is not in the page')
          if (container.hasChildNodes()) throw new Error('The container is not empty')
          calls.push(`attach ${name}`)
          containers.set(name, container)
          container.append(text, button)
        },
        detach: () => {
          calls.push(`detach ${name}`)
          text.remove()
          button.remove()
        },
        dispose: () => {
          calls.push(`dispose ${name}`)
          disposed.push(name)
        }
      }
    }
  }
  const reset = (): void => {
    created.length = 0
    disposed.length = 0
    calls.length = 0
    containers.clear()
  }
  return { type, created, disposed, calls, containers, reset }
}

// RWB-14, RWB-9 — one button per type, in order; a section gets its type's widths and content (RWB-15).
const offered = recordingType()
export const OffersEachType: Story = {
  args: { sectionTypes: [...builtinSectionTypes, offered.type] },
  beforeEach: offered.reset,
  play: async ({ canvas, userEvent }) => {
    await removeInitialSections(userEvent, canvas)
    const add = within(canvas.getByRole('region', { name: 'Add' }))
    const labels = add.getAllByRole('button', { name: /^Add / }).map((b) => b.textContent)
    await expect(labels).toEqual(['Add placeholder', 'Add recording'])
    await click(userEvent, canvas, 'button', 'Add recording')
    await waitFor(() => expect(canvas.getByText('section-5 content 1')).toBeVisible())
    const handle = canvas.getByRole('separator', { name: 'Resize Section 5' })
    await expect(handle).toHaveAttribute('aria-valuenow', '300')
    await expect(handle).toHaveAttribute('aria-valuemin', '240')
    await click(userEvent, canvas, 'button', 'Add recording')
    await waitFor(() => expect(canvas.getByText('section-6 content 2')).toBeVisible())
    await expect(canvas.getByText('section-5 content 1')).toBeInTheDocument()
    // RPL-7: each has an element of its own.
    await expect(new Set(offered.containers.values()).size).toBe(2)
  }
}

// RWB-16, RWB-17, RPL-8 — content is created once, and is the same after a tab switch and back.
const kept = recordingType()
export const KeepsContent: Story = {
  args: { sectionTypes: [...builtinSectionTypes, kept.type] },
  beforeEach: kept.reset,
  play: async ({ canvas, userEvent }) => {
    await removeInitialSections(userEvent, canvas)
    await click(userEvent, canvas, 'button', 'Add recording')
    await waitFor(() => expect(canvas.getByText('section-5 content 1')).toBeVisible())
    await click(userEvent, canvas, 'button', 'Add tab to Tabs')
    await waitFor(() => expect(canvas.queryByText('section-5 content 1')).toBeNull())
    await click(userEvent, canvas, 'tab', 'Tab 2')
    await waitFor(() => expect(canvas.getByText('section-5 content 1')).toBeVisible())
    await expect(kept.created).toEqual(['section-5 content 1'])
    await expect(kept.disposed).toEqual([])
    await expect(kept.calls).toEqual([
      'attach section-5 content 1',
      'detach section-5 content 1',
      'attach section-5 content 1'
    ])
  }
}

// RWB-18, RPL-6, RPL-9 — content removes its section, which disposes that content, detached first, and
// no other.
const removed = recordingType()
export const DisposesRemovedSection: Story = {
  args: { sectionTypes: [...builtinSectionTypes, removed.type] },
  beforeEach: removed.reset,
  play: async ({ canvas, userEvent }) => {
    await removeInitialSections(userEvent, canvas)
    await click(userEvent, canvas, 'button', 'Add recording')
    await click(userEvent, canvas, 'button', 'Add recording')
    await waitFor(() => expect(removed.created).toHaveLength(2))
    await removeSection(userEvent, canvas, 'Section 5')
    await waitFor(() => expect(removed.disposed).toEqual(['section-5 content 1']))
    await expect(canvas.getByText('section-6 content 2')).toBeInTheDocument()
    await expect(removed.created).toHaveLength(2)
    await expect(removed.calls).toEqual([
      'attach section-5 content 1',
      'attach section-6 content 2',
      'detach section-5 content 1',
      'dispose section-5 content 1'
    ])
  }
}

// RWB-18 — closing a tab disposes the content of its sections, on either row and also when another
// tab is shown.
const closed = recordingType()
export const DisposesClosedTab: Story = {
  args: { sectionTypes: [...builtinSectionTypes, closed.type] },
  beforeEach: closed.reset,
  play: async ({ canvas, userEvent }) => {
    await click(userEvent, canvas, 'button', 'Add recording')
    await waitFor(() => expect(closed.created).toHaveLength(1))
    await click(userEvent, canvas, 'button', 'Add tab to Tabs')
    await click(userEvent, canvas, 'button', 'Add recording')
    await waitFor(() => expect(closed.created).toHaveLength(2))
    await click(userEvent, canvas, 'button', 'Close Tab 2')
    await waitFor(() => expect(closed.disposed).toEqual(['section-5 content 1']))
    await click(userEvent, canvas, 'button', 'Close Project 1')
    await waitFor(() =>
      expect(closed.disposed).toEqual(['section-5 content 1', 'section-7 content 2'])
    )
    await expect(closed.created).toHaveLength(2)
  }
}

// RWB-16 — a section whose tab has never been shown has no content; it gets it when the tab is shown.
const unopened = recordingType()
export const CreatesNothingUnseen: Story = {
  args: { sectionTypes: [...builtinSectionTypes, unopened.type] },
  beforeEach: unopened.reset,
  play: async ({ canvas, userEvent }) => {
    await click(userEvent, canvas, 'button', 'Add tab to Tabs')
    await waitFor(() => expect(selectedTab(canvas, 'Tabs')).toBe('Tab 5'))
    // Both in one task, so React renders once, with the section added and its tab already left.
    const add = canvas.getByRole('button', { name: 'Add recording' })
    const tab = canvas.getByRole('tab', { name: 'Tab 2' })
    add.click()
    tab.click()
    await waitFor(() => expect(selectedTab(canvas, 'Tabs')).toBe('Tab 2'))
    await expect(unopened.created).toEqual([])
    await click(userEvent, canvas, 'tab', 'Tab 5')
    await waitFor(() => expect(canvas.getByText('section-6 content 1')).toBeVisible())
    await expect(unopened.created).toEqual(['section-6 content 1'])
  }
}

// A type that cannot create its content costs only that section, which says so and can be removed.
const working = recordingType()
const failingType: SectionType = {
  id: 'failing',
  label: 'failing',
  defaultWidth: 300,
  create: () => {
    throw new Error('no such device')
  }
}
export const FailsToCreate: Story = {
  args: { sectionTypes: [...builtinSectionTypes, working.type, failingType] },
  beforeEach: working.reset,
  play: async ({ canvas, userEvent }) => {
    await removeInitialSections(userEvent, canvas)
    await click(userEvent, canvas, 'button', 'Add recording')
    await click(userEvent, canvas, 'button', 'Add failing')
    const failed = within(await canvas.findByRole('region', { name: 'Section 6' }))
    await expect(await failed.findByRole('alert')).toHaveTextContent('no such device')
    // Also after a tab switch and back.
    await click(userEvent, canvas, 'button', 'Add tab to Tabs')
    await waitFor(() => expect(canvas.queryByRole('alert')).toBeNull())
    await click(userEvent, canvas, 'tab', 'Tab 2')
    await expect(await canvas.findByRole('alert')).toBeInTheDocument()
    await expect(canvas.getByText('section-5 content 1')).toBeInTheDocument()

    await removeSection(userEvent, canvas, 'Section 6')
    await waitFor(() => expect(sectionTitles(canvas)).toEqual(['Section 5', 'Add']))
    await expect(canvas.getByText('section-5 content 1')).toBeVisible()
    await expect(working.disposed).toEqual([])
  }
}

// RWB-19 — a section of an unknown type says so and can be removed; the others are as usual. The
// initial sections are placeholders, a type this workbench is not given.
const known = recordingType()
export const UnknownType: Story = {
  args: { sectionTypes: [known.type] },
  beforeEach: known.reset,
  play: async ({ canvas, userEvent }) => {
    const unknown = within(canvas.getByRole('region', { name: 'Section 3' }))
    await expect(unknown.getByText('Unknown section type: placeholder')).toBeVisible()
    await click(userEvent, canvas, 'button', 'Add recording')
    await waitFor(() => expect(canvas.getByText('section-5 content 1')).toBeVisible())
    await removeSection(userEvent, canvas, 'Section 3')
    await waitFor(() => expect(sectionTitles(canvas)).toEqual(['Section 4', 'Section 5', 'Add']))
  }
}

function Unmountable({ sectionTypes }: { sectionTypes: readonly SectionType[] }): JSX.Element {
  const [shown, setShown] = useState(true)
  return (
    <StrictMode>
      <button type="button" onClick={() => setShown(false)}>
        Unmount
      </button>
      {shown && <Workbench sectionTypes={sectionTypes} />}
    </StrictMode>
  )
}

// RWB-16, RWB-18 — StrictMode mounts, unmounts and mounts again: every section still ends up with one
// living content, the one it shows, and unmounting the workbench disposes all that is left. The type
// takes the placeholder's id, so the initial sections go through it too.
const strict = recordingType('placeholder')
export const StrictModeAndUnmount: Story = {
  args: { sectionTypes: [strict.type] },
  beforeEach: strict.reset,
  render: ({ sectionTypes }) => <Unmountable sectionTypes={sectionTypes} />,
  play: async ({ canvas, userEvent }) => {
    const living = (): string[] => strict.created.filter((c) => !strict.disposed.includes(c))
    const shown = (): (string | null)[] =>
      canvas.queryAllByText(/^section-\d+ content \d+$/).map((p) => p.textContent)
    await waitFor(() => expect(shown()).toHaveLength(2))
    await expect(living()).toEqual(shown())
    const before = strict.created.length
    await click(userEvent, canvas, 'button', 'Add placeholder')
    await waitFor(() => expect(shown()).toHaveLength(3))
    await expect(living()).toEqual(shown())
    await expect(strict.created).toHaveLength(before + 1)
    await click(userEvent, canvas, 'button', 'Unmount')
    await waitFor(() => expect(living()).toEqual([]))
    await expect(new Set(strict.disposed).size).toBe(strict.disposed.length)
    // RPL-9: each content ends detached, then disposed once, with no call after that.
    for (const name of strict.created) {
      const calls = strict.calls.filter((call) => call.endsWith(` ${name}`))
      await expect(calls.map((call) => call.split(' ')[0]).join(' ')).toMatch(
        /^(attach detach )*dispose$/
      )
    }
  }
}

/** The terminal type on an API of its own, for one story. */
function fakeTerminalType() {
  const api = fakeTerminalApi()
  const reset = (): void => {
    for (const calls of [api.created, api.written, api.resized, api.killed]) calls.length = 0
  }
  return { api, reset, type: terminalSectionType(api) }
}

/** Adds a terminal section as the only section of the shown tab, and waits for its screen. */
const addTerminal = async (
  userEvent: UserEventObject,
  canvas: Canvas,
  root: HTMLElement
): Promise<void> => {
  await click(userEvent, canvas, 'button', 'Add terminal')
  await waitFor(() => expect(element(root, '.xterm-screen')).toBeVisible())
}

// The terminal fills its section, through the elements between them (RTM-20), and takes on the theme
// that was set while it was not shown (RTM-26).
const filled = fakeTerminalType()
export const TerminalFillsSection: Story = {
  args: { sectionTypes: [...builtinSectionTypes, filled.type] },
  beforeEach: filled.reset,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const themed = element(canvasElement, '[data-theme]')
    const original = themed.dataset.theme
    const background = (): string =>
      getComputedStyle(element(canvasElement, '.xterm-scrollable-element')).backgroundColor
    const token = (): string =>
      getComputedStyle(element(canvasElement, '.terminal-section__view')).backgroundColor
    try {
      themed.dataset.theme = 'light'
      await removeInitialSections(userEvent, canvas)
      await addTerminal(userEvent, canvas, canvasElement)
      const height = (selector: string): number =>
        element(canvasElement, selector).getBoundingClientRect().height
      await expect(height('.terminal-section')).toBeCloseTo(height('.section-deck__content'))
      await waitFor(() => expect(filled.api.resized).toHaveLength(1))
      await waitFor(() => expect(background()).toBe(token()))
      const light = background()

      await click(userEvent, canvas, 'button', 'Add tab to Tabs')
      await waitFor(() => expect(canvasElement.querySelector('.xterm')).toBeNull())
      themed.dataset.theme = 'dark'
      await click(userEvent, canvas, 'tab', 'Tab 2')
      await waitFor(() => expect(background()).toBe(token()))
      await expect(background()).not.toBe(light)
      await expect(filled.api.resized).toHaveLength(1)
    } finally {
      themed.dataset.theme = original
    }
  }
}

// RTM-16 — adding a terminal section starts one process for it; none runs before.
const started = fakeTerminalType()
export const AddsTerminal: Story = {
  args: { sectionTypes: [...builtinSectionTypes, started.type] },
  beforeEach: started.reset,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await removeInitialSections(userEvent, canvas)
    await expect(started.api.created).toEqual([])
    await addTerminal(userEvent, canvas, canvasElement)
    await expect(sectionTitles(canvas)).toEqual(['Section 5', 'Add'])
    await expect(started.api.created).toHaveLength(1)
    await expect(started.api.created[0]).toMatchObject({ command: 'pwsh', args: ['-NoLogo'] })
    const handle = canvas.getByRole('separator', { name: 'Resize Section 5' })
    await expect(handle).toHaveAttribute('aria-valuenow', '640')
    await expect(handle).toHaveAttribute('aria-valuemin', '240')
  }
}

// RTM-21 — a terminal keeps its screen and its process across a tab switch.
const switched = fakeTerminalType()
export const KeepsTerminal: Story = {
  args: { sectionTypes: [...builtinSectionTypes, switched.type] },
  beforeEach: switched.reset,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await removeInitialSections(userEvent, canvas)
    await addTerminal(userEvent, canvas, canvasElement)
    switched.api.pushData('before')
    await waitFor(() => expect(screenLines(canvasElement)[0]).toBe('before'))
    await click(userEvent, canvas, 'button', 'Add tab to Tabs')
    await waitFor(() => expect(canvasElement.querySelector('.xterm')).toBeNull())
    await click(userEvent, canvas, 'tab', 'Tab 2')
    await waitFor(() => expect(screenLines(canvasElement)[0]).toBe('before'))
    await expect(switched.api.created).toHaveLength(1)
    await expect(switched.api.killed).toEqual([])
  }
}

// RTM-22 — removing a terminal section, or closing its tab, ends its process and no other.
const ended = fakeTerminalType()
export const EndsTerminals: Story = {
  args: { sectionTypes: [...builtinSectionTypes, ended.type] },
  beforeEach: ended.reset,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await removeInitialSections(userEvent, canvas)
    await addTerminal(userEvent, canvas, canvasElement)
    await click(userEvent, canvas, 'button', 'Add tab to Tabs')
    await waitFor(() => expect(canvasElement.querySelector('.xterm')).toBeNull())
    await addTerminal(userEvent, canvas, canvasElement)
    const [inClosedTab, removedByButton] = ended.api.created.map(({ id }) => id)
    await click(userEvent, canvas, 'button', 'Remove section')
    await waitFor(() => expect(ended.api.killed).toEqual([removedByButton]))
    await click(userEvent, canvas, 'button', 'Close Tab 2')
    await waitFor(() => expect(ended.api.killed).toEqual([removedByButton, inClosedTab]))
  }
}

// RTM-17 — the keys that the deck and the tab control act on elsewhere go to a focused terminal, and
// change nothing else. There is a tab before and after the terminal's in both rows, so each would act.
const typed = fakeTerminalType()
export const TerminalTakesKeys: Story = {
  args: { sectionTypes: [...builtinSectionTypes, typed.type] },
  beforeEach: typed.reset,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await click(userEvent, canvas, 'button', 'Add tab to Projects')
    await click(userEvent, canvas, 'button', 'Add tab to Projects')
    await click(userEvent, canvas, 'tab', 'Project 5')
    await click(userEvent, canvas, 'button', 'Add tab to Tabs')
    await click(userEvent, canvas, 'button', 'Add tab to Tabs')
    await click(userEvent, canvas, 'tab', 'Tab 9')
    await addTerminal(userEvent, canvas, canvasElement)
    const shown = () => ({
      projects: tabNames(canvas, 'Projects'),
      project: selectedTab(canvas, 'Projects'),
      tabs: tabNames(canvas, 'Tabs'),
      tab: selectedTab(canvas, 'Tabs'),
      sections: sectionTitles(canvas)
    })
    const before = shown()
    await expect(before).toEqual({
      projects: ['Project 1', 'Project 5', 'Project 7'],
      project: 'Project 5',
      tabs: ['Tab 6', 'Tab 9', 'Tab 10'],
      tab: 'Tab 9',
      sections: ['Section 11', 'Add']
    })

    await userEvent.click(element(canvasElement, '.xterm-screen'))
    const input = canvas.getByRole('textbox', { name: 'Terminal input' })
    await expect(input).toHaveFocus()
    await userEvent.keyboard('hl{Shift>}HJKL{/Shift}')
    pressKey(input, { key: 'h', code: 'KeyH', keyCode: 72, ctrlKey: true })
    pressKey(input, { key: 'j', code: 'KeyJ', keyCode: 74, ctrlKey: true })
    pressKey(input, { key: 'k', code: 'KeyK', keyCode: 75, ctrlKey: true })
    pressKey(input, { key: 'l', code: 'KeyL', keyCode: 76, ctrlKey: true })
    pressKey(input, { key: 'Delete', code: 'Delete', keyCode: 46 })
    pressKey(input, { key: 'Insert', code: 'Insert', keyCode: 45 })
    await waitFor(() => expect(typed.api.input()).toBe('hlHJKL\x08\x0a\x0b\x0c\x1b[3~\x1b[2~'))
    await expect(shown()).toEqual(before)
    await expect(input).toHaveFocus()

    // Shift+Escape sends the process an escape; Escape alone leaves the terminal and sends nothing.
    const sent = typed.api.input()
    pressKey(input, { key: 'Escape', code: 'Escape', keyCode: 27, shiftKey: true })
    await waitFor(() => expect(typed.api.input()).toBe(`${sent}\x1b`))
    await expect(input).toHaveFocus()
    // By userEvent, whose keyup goes to what has focus by then, as in a browser.
    await userEvent.keyboard('{Escape}')
    await expect(input.closest('.section-deck__section')).toHaveFocus()
    await expect(typed.api.input()).toBe(`${sent}\x1b`)
  }
}
