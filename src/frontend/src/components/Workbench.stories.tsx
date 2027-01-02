import { StrictMode, useState, type JSX } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, waitFor, within, type UserEventObject } from 'storybook/test'
import { reactContent } from '@stoa/plugin-api/react'
import type { SectionType } from '@stoa/plugin-api/frontend'
import type { CommandsApi, LayoutApi, WindowCommandRequest } from '../../../shared/api'
import type { ControlResponse } from '../../../shared/controlProtocol'
import {
  apply,
  findNode,
  initialLayout,
  ownerContext,
  type Envelope,
  type LayoutNode,
  type LayoutState
} from '../../../shared/layout'
import { Workbench, type WorkbenchProps } from './Workbench'

// Stands in for the type of the initial sections (RWB-11), which a plugin contributes.
const placeholderType: SectionType = {
  id: 'placeholder',
  label: 'placeholder',
  defaultWidth: 320,
  create: (_sectionId, { remove }) =>
    reactContent(() => (
      <>
        <p>Placeholder content</p>
        <button type="button" onClick={remove}>
          Remove section
        </button>
      </>
    ))
}

/**
 * An owner of a layout in memory, which carries out and reports an operation before `apply` returns, or
 * only when released if it holds them, as the backend answers later.
 * As from the backend, every state is a fresh copy.
 */
function memorySource() {
  let state = initialLayout()
  let seq = 0
  let handled = 0
  /** The operations not carried out yet, oldest first; null when none are held. */
  let held: (() => void)[] | null = null
  const listeners = new Set<Parameters<LayoutApi['subscribe']>[0]>()
  const handle = (envelope: Envelope): void => {
    const result = apply(state, envelope, ownerContext)
    if (result.ok) state = result.state
    for (const listener of [...listeners]) listener(structuredClone(state), handled)
  }
  const source: LayoutApi = {
    get: () => Promise.resolve(structuredClone(state)),
    apply: (envelope) => {
      const own = ++seq
      const carryOut = (): void => {
        handled = own
        handle(envelope)
      }
      if (held) held.push(carryOut)
      else carryOut()
      return own
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
  }
  return {
    source,
    /** An operation that does not come from the workbench. */
    fromOutside: (node: string, op: string, args: Record<string, unknown>) =>
      handle({ node, op, args }),
    node: (id: string): LayoutNode | undefined => findNode(state, id),
    /** From now on, operations from the workbench wait for `release`. */
    hold: (): void => {
      held = []
    },
    heldCount: (): number => held?.length ?? 0,
    /** Carries out and acknowledges the oldest held operation, and waits until that is rendered. */
    release: async (): Promise<void> => {
      held?.shift()?.()
      await new Promise(requestAnimationFrame)
    },
    reset: (to: LayoutState = initialLayout()): void => {
      state = to
      handled = seq
      held = null
    }
  }
}

const owner = memorySource()

/** Asks the workbench for commands, as the backend does, and returns the answer. */
function memoryCommands() {
  const listeners = new Set<(request: WindowCommandRequest) => void>()
  let answer: ControlResponse | undefined
  /** How many subscribers there were at each call of `listening`. */
  let subscribersWhenListening: number[] = []
  const source: CommandsApi = {
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    listening: () => void subscribersWhenListening.push(listeners.size),
    answer: (response) => {
      answer = response
    }
  }
  const run = (command: string, node: string, args = {}): ControlResponse | undefined => {
    answer = undefined
    for (const listener of [...listeners]) listener({ id: 1, command, node, args })
    return answer
  }
  return {
    source,
    run,
    subscriberCount: (): number => listeners.size,
    subscribersWhenListening: (): readonly number[] => subscribersWhenListening,
    reset: (): void => {
      subscribersWhenListening = []
    }
  }
}

const commands = memoryCommands()

type Canvas = Parameters<NonNullable<Story['play']>>[0]['canvas']

const meta = {
  title: 'Controls/Workbench',
  component: Workbench,
  args: {
    layoutSource: owner.source,
    commandSource: commands.source,
    sectionTypes: [placeholderType]
  },
  beforeEach: () => {
    owner.reset()
    commands.reset()
  },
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

// RWB-7 — pinned state, width and focused section are kept per tab of the second row across a tab
// switch. The add section has no state, so its pin toggle does nothing.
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

// RWB-4 — without a tab of the second row the panel shows the hint, and the add buttons still work.
export const ClosesAllTabs: Story = {
  play: async ({ canvas, userEvent }) => {
    await click(userEvent, canvas, 'button', 'Close Tab 2')
    await waitFor(() => expect(canvas.getByText(/No tab selected/)).toBeVisible())
    await expect(canvas.queryByRole('group', { name: 'Sections' })).toBeNull()
    await click(userEvent, canvas, 'button', 'Close Project 1')
    await waitFor(() => expect(canvas.queryAllByRole('tab')).toEqual([]))
    await expect(canvas.getByText(/No tab selected/)).toBeVisible()
    // RWB-2 — there is no second row to add to.
    await click(userEvent, canvas, 'button', 'Add tab to Tabs')
    await expect(canvas.queryAllByRole('tab')).toEqual([])
    await expect(owner.node('tabs-0')).toHaveProperty('tabs', [])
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

// RWB-5, RWB-7 — each tab of the second row has its own sections, and each tab of the first row comes
// back to its tab of the second row.
export const SectionsPerSecondRowTab: Story = {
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
    // Without a tab of the second row the panel takes it.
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
 * A section type that records what happens to its content. Each content shows its own number and has
 * an input to type in. Made without React, since content may use anything (RPL-7).
 */
function recordingType(id = 'recording') {
  const created: string[] = []
  /** Every call on every content, as `attach recording-5 content 1`. */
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
      const input = document.createElement('input')
      input.setAttribute('aria-label', `Input of ${name}`)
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
          container.append(text, input, button)
        },
        detach: () => {
          calls.push(`detach ${name}`)
          text.remove()
          input.remove()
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
  args: { sectionTypes: [placeholderType, offered.type] },
  beforeEach: offered.reset,
  play: async ({ canvas, userEvent }) => {
    await removeInitialSections(userEvent, canvas)
    const add = within(canvas.getByRole('region', { name: 'Add' }))
    const labels = add.getAllByRole('button', { name: /^Add / }).map((b) => b.textContent)
    await expect(labels).toEqual(['Add placeholder', 'Add recording'])
    await click(userEvent, canvas, 'button', 'Add recording')
    await waitFor(() => expect(canvas.getByText('recording-5 content 1')).toBeVisible())
    const handle = canvas.getByRole('separator', { name: 'Resize Section 5' })
    await expect(handle).toHaveAttribute('aria-valuenow', '300')
    await expect(handle).toHaveAttribute('aria-valuemin', '240')
    await click(userEvent, canvas, 'button', 'Add recording')
    await waitFor(() => expect(canvas.getByText('recording-6 content 2')).toBeVisible())
    await expect(canvas.getByText('recording-5 content 1')).toBeInTheDocument()
    // RPL-7: each has an element of its own.
    await expect(new Set(offered.containers.values()).size).toBe(2)
    // Content can fill its section.
    const container = offered.containers.get('recording-5 content 1')
    const available = container?.closest('.section-deck__content')?.getBoundingClientRect().height
    await expect(available).toBeGreaterThan(200)
    await expect(container?.getBoundingClientRect().height).toBeCloseTo(available ?? 0)
  }
}

// RWB-16, RWB-17, RPL-8 — content is created once, and is the same after a tab switch and back, with
// what was typed in it.
const kept = recordingType()
export const KeepsContent: Story = {
  args: { sectionTypes: [placeholderType, kept.type] },
  beforeEach: kept.reset,
  play: async ({ canvas, userEvent }) => {
    await removeInitialSections(userEvent, canvas)
    await click(userEvent, canvas, 'button', 'Add recording')
    await waitFor(() => expect(canvas.getByText('recording-5 content 1')).toBeVisible())
    const input = canvas.getByRole('textbox', { name: 'Input of recording-5 content 1' })
    await userEvent.type(input, 'before')
    await click(userEvent, canvas, 'button', 'Add tab to Tabs')
    await waitFor(() => expect(canvas.queryByText('recording-5 content 1')).toBeNull())
    await click(userEvent, canvas, 'tab', 'Tab 2')
    await waitFor(() => expect(canvas.getByText('recording-5 content 1')).toBeVisible())
    await expect(canvas.getByRole('textbox')).toBe(input)
    await expect(input).toHaveValue('before')
    await expect(kept.created).toEqual(['recording-5 content 1'])
    await expect(kept.disposed).toEqual([])
    await expect(kept.calls).toEqual([
      'attach recording-5 content 1',
      'detach recording-5 content 1',
      'attach recording-5 content 1'
    ])
  }
}

// RWB-18, RPL-6, RPL-9 — content removes its section, which disposes that content, detached first, and
// no other.
const removed = recordingType()
export const DisposesRemovedSection: Story = {
  args: { sectionTypes: [placeholderType, removed.type] },
  beforeEach: removed.reset,
  play: async ({ canvas, userEvent }) => {
    await removeInitialSections(userEvent, canvas)
    await click(userEvent, canvas, 'button', 'Add recording')
    await click(userEvent, canvas, 'button', 'Add recording')
    await waitFor(() => expect(removed.created).toHaveLength(2))
    await removeSection(userEvent, canvas, 'Section 5')
    await waitFor(() => expect(removed.disposed).toEqual(['recording-5 content 1']))
    await expect(canvas.getByText('recording-6 content 2')).toBeInTheDocument()
    await expect(removed.created).toHaveLength(2)
    await expect(removed.calls).toEqual([
      'attach recording-5 content 1',
      'attach recording-6 content 2',
      'detach recording-5 content 1',
      'dispose recording-5 content 1'
    ])
  }
}

// RWB-18 — closing a tab disposes the content of its sections, on either row and also when another
// tab is shown.
const closed = recordingType()
export const DisposesClosedTab: Story = {
  args: { sectionTypes: [placeholderType, closed.type] },
  beforeEach: closed.reset,
  play: async ({ canvas, userEvent }) => {
    await click(userEvent, canvas, 'button', 'Add recording')
    await waitFor(() => expect(closed.created).toHaveLength(1))
    await click(userEvent, canvas, 'button', 'Add tab to Tabs')
    await click(userEvent, canvas, 'button', 'Add recording')
    await waitFor(() => expect(closed.created).toHaveLength(2))
    await click(userEvent, canvas, 'button', 'Close Tab 2')
    await waitFor(() => expect(closed.disposed).toEqual(['recording-5 content 1']))
    await click(userEvent, canvas, 'button', 'Close Project 1')
    await waitFor(() =>
      expect(closed.disposed).toEqual(['recording-5 content 1', 'recording-7 content 2'])
    )
    await expect(closed.created).toHaveLength(2)
  }
}

// RWB-16 — a section whose tab has never been shown has no content; it gets it when the tab is shown.
const unopened = recordingType()
export const CreatesNothingUnseen: Story = {
  args: { sectionTypes: [placeholderType, unopened.type] },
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
    await waitFor(() => expect(canvas.getByText('recording-6 content 1')).toBeVisible())
    await expect(unopened.created).toEqual(['recording-6 content 1'])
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
  args: { sectionTypes: [placeholderType, working.type, failingType] },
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
    await expect(canvas.getByText('recording-5 content 1')).toBeInTheDocument()

    await removeSection(userEvent, canvas, 'Section 6')
    await waitFor(() => expect(sectionTitles(canvas)).toEqual(['Section 5', 'Add']))
    await expect(canvas.getByText('recording-5 content 1')).toBeVisible()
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
    await waitFor(() => expect(canvas.getByText('recording-5 content 1')).toBeVisible())
    await removeSection(userEvent, canvas, 'Section 3')
    await waitFor(() => expect(sectionTitles(canvas)).toEqual(['Section 4', 'Section 5', 'Add']))
  }
}

function Unmountable(props: WorkbenchProps): JSX.Element {
  const [shown, setShown] = useState(true)
  return (
    <StrictMode>
      <button type="button" onClick={() => setShown(false)}>
        Unmount
      </button>
      {shown && <Workbench {...props} />}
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
  render: (args) => <Unmountable {...args} />,
  play: async ({ canvas, userEvent }) => {
    const living = (): string[] => strict.created.filter((c) => !strict.disposed.includes(c))
    const shown = (): (string | null)[] =>
      canvas.queryAllByText(/^placeholder-\d+ content \d+$/).map((p) => p.textContent)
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

// RTC-5, RSD-21, RSD-31 — the keys that the deck and the tab control act on elsewhere are left to an
// input in the content, and change nothing else. There is a tab before and after the shown one in both
// rows, so each would act.
const typed = recordingType()
export const ContentTakesKeys: Story = {
  args: { sectionTypes: [placeholderType, typed.type] },
  beforeEach: typed.reset,
  play: async ({ canvas, userEvent }) => {
    await click(userEvent, canvas, 'button', 'Add tab to Projects')
    await click(userEvent, canvas, 'button', 'Add tab to Projects')
    await click(userEvent, canvas, 'tab', 'Project 5')
    await click(userEvent, canvas, 'button', 'Add tab to Tabs')
    await click(userEvent, canvas, 'button', 'Add tab to Tabs')
    await click(userEvent, canvas, 'tab', 'Tab 9')
    await click(userEvent, canvas, 'button', 'Add recording')
    const input = await canvas.findByRole('textbox', { name: 'Input of recording-11 content 1' })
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

    // The keys that nothing on the way up to the document has stopped or prevented.
    const leftAlone: string[] = []
    const note = (event: KeyboardEvent): void => {
      if (['Shift', 'Control'].includes(event.key) || event.defaultPrevented) return
      leftAlone.push(event.ctrlKey ? `Ctrl+${event.key}` : event.key)
    }
    document.addEventListener('keydown', note)
    try {
      await userEvent.click(input)
      await expect(input).toHaveFocus()
      await userEvent.keyboard('hl{Shift>}HJKL{/Shift}')
      await userEvent.keyboard('{Control>}hjkl{/Control}{Delete}{Insert}')
      await userEvent.keyboard('{Shift>}{Escape}{/Shift}')
      await expect(leftAlone).toEqual([
        ...['h', 'l', 'H', 'J', 'K', 'L'],
        ...['Ctrl+h', 'Ctrl+j', 'Ctrl+k', 'Ctrl+l'],
        ...['Delete', 'Insert', 'Escape']
      ])
      await expect(input).toHaveValue('hlHJKL')
      await expect(input).toHaveFocus()
      await expect(shown()).toEqual(before)

      // Escape alone is the deck's: it leaves the content.
      leftAlone.length = 0
      await userEvent.keyboard('{Escape}')
      await expect(canvas.getByRole('region', { name: 'Section 11' })).toHaveFocus()
      await expect(leftAlone).toEqual([])
    } finally {
      document.removeEventListener('keydown', note)
    }
  }
}

// RWB-28 — a change from elsewhere shows, and leaves alone the focus and the content that it does not
// concern. A section added without a width has its type's default width.
const outside = recordingType()
export const ChangesFromOutside: Story = {
  args: { sectionTypes: [placeholderType, outside.type] },
  beforeEach: outside.reset,
  play: async ({ canvas, userEvent }) => {
    await click(userEvent, canvas, 'button', 'Add recording')
    const input = await canvas.findByRole('textbox', { name: 'Input of recording-5 content 1' })
    await userEvent.click(input)
    await expect(input).toHaveFocus()

    owner.fromOutside('tabs-1', 'rename', { child: 'sections-2', title: 'Renamed' })
    owner.fromOutside('sections-2', 'resize', { child: 'placeholder-3', width: 200 })
    owner.fromOutside('sections-2', 'remove', { child: 'placeholder-4' })
    await waitFor(() => expect(sectionTitles(canvas)).toEqual(['Section 3', 'Section 5', 'Add']))
    await expect(tabNames(canvas, 'Tabs')).toEqual(['Renamed'])
    const handle = (name: string): HTMLElement =>
      canvas.getByRole('separator', { name: `Resize ${name}` })
    await expect(handle('Section 3')).toHaveAttribute('aria-valuenow', '200')
    await expect(input).toHaveFocus()

    // The layout's focused section changes, so the focus in the deck follows.
    owner.fromOutside('sections-2', 'focus', { child: 'placeholder-3' })
    await waitFor(() => expect(canvas.getByRole('region', { name: 'Section 3' })).toHaveFocus())
    owner.fromOutside('sections-2', 'add', { type: 'recording' })
    await waitFor(() => expect(canvas.getByRole('region', { name: 'Section 6' })).toHaveFocus())
    await expect(handle('Section 6')).toHaveAttribute('aria-valuenow', '300')
    await expect(outside.calls).toEqual([
      'attach recording-5 content 1',
      'attach recording-6 content 2'
    ])

    owner.fromOutside('sections-2', 'remove', { child: 'recording-5' })
    await waitFor(() => expect(outside.disposed).toEqual(['recording-5 content 1']))
  }
}

// RWB-27 — own operations show before the owner has answered, and its late answers undo none of them. An
// added section needs an id from the owner, so it shows with the answer.
export const ShowsOwnOperationsAtOnce: Story = {
  play: async ({ canvas, userEvent }) => {
    const region = (name: string): HTMLElement => canvas.getByRole('region', { name })
    const handle = canvas.getByRole('separator', { name: 'Resize Section 3' })
    await waitFor(() => expect(region('Section 3')).toHaveFocus())
    owner.hold()

    await userEvent.keyboard('l')
    await expect(region('Section 4')).toHaveFocus()
    await expect(region('Section 4')).toHaveAttribute('tabindex', '0')
    await userEvent.keyboard('h')
    await expect(region('Section 3')).toHaveFocus()
    await expect(region('Section 3')).toHaveAttribute('tabindex', '0')
    handle.focus()
    await userEvent.keyboard('{ArrowRight}')
    await expect(handle).toHaveAttribute('aria-valuenow', '336')
    await userEvent.keyboard('{ArrowRight}')
    await expect(handle).toHaveAttribute('aria-valuenow', '352')

    await expect(owner.heldCount()).toBe(4)
    while (owner.heldCount() > 0) {
      await owner.release()
      await expect(region('Section 3')).toHaveAttribute('tabindex', '0')
      await expect(handle).toHaveFocus()
      await expect(handle).toHaveAttribute('aria-valuenow', '352')
    }

    await click(userEvent, canvas, 'button', 'Add placeholder')
    await expect(owner.heldCount()).toBe(1)
    await expect(sectionTitles(canvas)).toEqual(['Section 3', 'Section 4', 'Add'])
    await owner.release()
    await expect(sectionTitles(canvas)).toEqual(['Section 3', 'Section 4', 'Section 5', 'Add'])
    await expect(region('Section 5')).toHaveFocus()
  }
}

// RWB-30 — a layout of another shape gives a message in place of the tab control.
export const UnsupportedLayout: Story = {
  beforeEach: () =>
    owner.reset({ ...initialLayout(), root: { type: 'placeholder', id: 'placeholder-1' } }),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('This layout is not supported.')).toBeVisible()
    await expect(canvas.queryByTestId('tab-control')).toBeNull()
  }
}

// RWB-31 — focus on the add section stays there, also across a tab switch, and is not in the layout. It
// ends when a section gets focus, also the one that the layout has as focused all along, and when the
// layout's focused section changes.
export const FocusesAddSection: Story = {
  play: async ({ canvas, userEvent }) => {
    const region = (name: string): HTMLElement => canvas.getByRole('region', { name })
    const expectFocused = (name: string): Promise<void> =>
      waitFor(() => expect(region(name)).toHaveFocus())
    const layoutFocus = (id: string) =>
      expect(owner.node('sections-2')).toHaveProperty('focusedId', id)
    const leaveAndReturn = async (): Promise<void> => {
      await click(userEvent, canvas, 'tab', 'Tab 5')
      await waitFor(() => expect(sectionTitles(canvas)).toEqual(['Add']))
      await click(userEvent, canvas, 'tab', 'Tab 2')
      await waitFor(() => expect(sectionTitles(canvas)).toEqual(['Section 3', 'Section 4', 'Add']))
    }
    await click(userEvent, canvas, 'button', 'Add tab to Tabs')
    await waitFor(() => expect(selectedTab(canvas, 'Tabs')).toBe('Tab 5'))
    await click(userEvent, canvas, 'tab', 'Tab 2')
    await expectFocused('Section 3')
    await userEvent.keyboard('ll')
    await expectFocused('Add')
    await layoutFocus('placeholder-4')

    // A change that does not concern the focused section leaves it there.
    owner.fromOutside('sections-2', 'resize', { child: 'placeholder-3', width: 200 })
    await waitFor(() =>
      expect(canvas.getByRole('separator', { name: 'Resize Section 3' })).toHaveAttribute(
        'aria-valuenow',
        '200'
      )
    )
    await expectFocused('Add')
    await leaveAndReturn()
    await expectFocused('Add')
    await layoutFocus('placeholder-4')

    await userEvent.click(within(region('Section 4')).getByText('Placeholder content'))
    await expectFocused('Section 4')
    await expect(region('Section 4')).toHaveAttribute('tabindex', '0')
    await leaveAndReturn()
    await expectFocused('Section 4')

    await userEvent.keyboard('l')
    await expectFocused('Add')
    owner.fromOutside('sections-2', 'focus', { child: 'placeholder-3' })
    await expectFocused('Section 3')
    // Forgotten for good, also when the layout's focused section is the earlier one again.
    owner.fromOutside('sections-2', 'focus', { child: 'placeholder-4' })
    await expectFocused('Section 4')
  }
}

// RCM-23, RCM-24, RCM-27 — a window-only command acts on the shown deck, also when its add section is
// the focused one; any other deck is answered as not shown, and a tab switch changes which that is.
export const RunsWindowCommands: Story = {
  play: async ({ canvas, userEvent }) => {
    const success = { id: 1, ok: true, result: null }
    const notShown = expect.objectContaining({
      error: expect.objectContaining({ code: 'not-shown' }) as unknown
    }) as unknown
    const first = canvas.getByRole('region', { name: 'Section 3' })
    await waitFor(() => expect(first).toHaveFocus())
    await expect(commands.run('sections.enterContent', 'sections-2')).toEqual(success)
    await expect(within(first).getByRole('button', { name: 'Remove section' })).toHaveFocus()
    await expect(commands.run('sections.leaveContent', 'sections-2')).toEqual(success)
    await expect(first).toHaveFocus()

    await click(userEvent, canvas, 'button', 'Add tab to Tabs')
    await waitFor(() => expect(sectionTitles(canvas)).toEqual(['Add']))
    await expect(commands.run('sections.enterContent', 'sections-2')).toEqual(notShown)
    await expect(commands.run('sections.enterContent', 'sections-5')).toEqual(success)
    await expect(canvas.getByRole('button', { name: 'Add placeholder' })).toHaveFocus()
    await expect(commands.run('sections.leaveContent', 'sections-5')).toEqual(success)
    await expect(canvas.getByRole('region', { name: 'Add' })).toHaveFocus()
  }
}

let layoutIsKnown: Promise<void>
let makeLayoutKnown: () => void

// RCE-30 — the workbench tells that it listens only once it has its layout, as until then every
// window-only command would be answered as not shown.
export const ListensOnceItHasTheLayout: Story = {
  args: {
    layoutSource: {
      ...owner.source,
      get: async () => {
        await layoutIsKnown
        return owner.source.get()
      }
    }
  },
  beforeEach: () => {
    layoutIsKnown = new Promise((resolve) => {
      makeLayoutKnown = resolve
    })
  },
  play: async ({ canvas }) => {
    await waitFor(() => expect(commands.subscriberCount()).toBe(1))
    await new Promise(requestAnimationFrame)
    await expect(commands.subscribersWhenListening()).toEqual([])

    makeLayoutKnown()
    await waitFor(() => expect(commands.subscribersWhenListening()).toEqual([1]))
    await expect(canvas.getByRole('region', { name: 'Section 3' })).toBeInTheDocument()
  }
}
