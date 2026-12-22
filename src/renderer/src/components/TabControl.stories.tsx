import type { Decorator, Meta, StoryObj } from '@storybook/react-vite'
import { useRef, useState, type JSX } from 'react'
import { expect, fn, waitFor, type UserEventObject } from 'storybook/test'
import { moveItem, selectionAfterClose, type OuterTab } from '../../../shared/tabs'
import { TabControl, type TabControlProps } from './TabControl'

const tabs: OuterTab[] = [
  {
    id: 'p1',
    label: 'Project one',
    closable: true,
    tabs: [
      { id: 'p1-a', label: 'Shell', closable: true },
      { id: 'p1-b', label: 'Editor', closable: true }
    ]
  },
  { id: 'p2', label: 'Project two', closable: true, tabs: [{ id: 'p2-a', label: 'Logs' }] },
  { id: 'p3', label: 'Project three', tabs: [] }
]

// Holds selection and the tab list like the app would, and still forwards to the spies in args.
function Stateful(props: TabControlProps): JSX.Element {
  const [tabs, setTabs] = useState(props.tabs)
  const [outerId, setOuterId] = useState(props.selectedOuterId)
  const [innerId, setInnerId] = useState(props.selectedInnerId)
  const counter = useRef(0)
  const firstInner = (outer: string | null): string | null =>
    tabs.find((t) => t.id === outer)?.tabs[0]?.id ?? null

  return (
    <TabControl
      {...props}
      tabs={tabs}
      selectedOuterId={outerId}
      selectedInnerId={innerId}
      onSelect={(level, id) => {
        props.onSelect(level, id)
        if (level === 'outer') {
          setOuterId(id)
          setInnerId(firstInner(id))
        } else setInnerId(id)
      }}
      onClose={
        props.onClose &&
        ((level, id) => {
          props.onClose?.(level, id)
          if (level === 'outer') {
            const next = selectionAfterClose(
              tabs.map((t) => t.id),
              id
            )
            setTabs(tabs.filter((t) => t.id !== id))
            if (id === outerId) {
              setOuterId(next)
              setInnerId(firstInner(next))
            }
          } else {
            const row = tabs.find((t) => t.id === outerId)?.tabs ?? []
            const next = selectionAfterClose(
              row.map((t) => t.id),
              id
            )
            setTabs(
              tabs.map((t) =>
                t.id === outerId ? { ...t, tabs: t.tabs.filter((i) => i.id !== id) } : t
              )
            )
            if (id === innerId) setInnerId(next)
          }
        })
      }
      onAdd={
        props.onAdd &&
        ((level) => {
          props.onAdd?.(level)
          const node = { id: `new-${++counter.current}`, label: 'New tab', closable: true }
          if (level === 'outer') setTabs([...tabs, { ...node, tabs: [] }])
          else setTabs(tabs.map((t) => (t.id === outerId ? { ...t, tabs: [...t.tabs, node] } : t)))
        })
      }
      onReorder={
        props.onReorder &&
        ((level, id, toIndex) => {
          props.onReorder?.(level, id, toIndex)
          const reorder = <T extends { id: string }>(row: T[]): T[] =>
            moveItem(
              row.map((t) => t.id),
              id,
              toIndex
            ).map((i) => row.find((t) => t.id === i) as T)
          if (level === 'outer') setTabs(reorder(tabs))
          else setTabs(tabs.map((t) => (t.id === outerId ? { ...t, tabs: reorder(t.tabs) } : t)))
        })
      }
    />
  )
}

const meta = {
  title: 'Controls/TabControl',
  component: TabControl,
  args: {
    tabs,
    selectedOuterId: 'p1',
    selectedInnerId: 'p1-a',
    outerLabel: 'Projects',
    innerLabel: 'Views',
    onSelect: fn(),
    onClose: fn(),
    onAdd: fn(),
    children: 'Panel content'
  },
  render: (args) => <Stateful {...args} />,
  parameters: {
    layout: 'padded',
    a11y: {
      test: 'error',
      config: {
        // The close and add buttons sit inside the tablist by design: close is a sibling of its
        // tab in a role=presentation item, and the keyboard path is the close/add command.
        rules: [{ id: 'aria-required-children', enabled: false }]
      }
    }
  }
} satisfies Meta<typeof TabControl>

export default meta
type Story = StoryObj<typeof meta>

// RTC-1 — two rows and one panel render.
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('tablist')).toHaveLength(2)
    await expect(canvas.getAllByRole('tab', { selected: true })).toHaveLength(2)
    await expect(canvas.getByRole('tabpanel')).toHaveAccessibleName('Shell')
  }
}

const press = (
  target: HTMLElement,
  key: string,
  mods: Pick<KeyboardEventInit, 'ctrlKey' | 'shiftKey'> = {}
): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', { key, ...mods, bubbles: true, cancelable: true })
  target.dispatchEvent(event)
  return event
}

const shift = { shiftKey: true }
const ctrl = { ctrlKey: true }

// RTC-2 — clicking a tab selects it at either level.
export const SelectsByPointer: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('tab', { name: 'Editor' }))
    await expect(args.onSelect).toHaveBeenLastCalledWith('inner', 'p1-b')
    await expect(canvas.getByRole('tab', { name: 'Editor' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    await userEvent.click(canvas.getByRole('tab', { name: 'Project two' }))
    await expect(args.onSelect).toHaveBeenLastCalledWith('outer', 'p2')
    await expect(canvas.getByRole('tab', { name: 'Project two' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    await expect(canvas.getByRole('tab', { name: 'Logs' })).toBeInTheDocument()
  }
}

// RTC-3, RTC-19 — Shift+L/H and Shift+K/J step the selection of the outer and inner row from the
// focused panel, stop at both ends (where the key is still prevented) and leave focus on the panel.
export const SelectsByKey: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const panel = canvas.getByRole('tabpanel')
    const selected = async (name: string): Promise<void> =>
      expect(canvas.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true')
    panel.focus()
    await userEvent.keyboard('{Shift>}K{/Shift}')
    await expect(args.onSelect).toHaveBeenLastCalledWith('inner', 'p1-b')
    await selected('Editor')
    await expect(panel).toHaveAccessibleName('Editor')
    await userEvent.keyboard('{Shift>}K{/Shift}')
    await expect(args.onSelect).toHaveBeenCalledTimes(1)
    await expect(press(panel, 'K', shift).defaultPrevented).toBe(true)
    await userEvent.keyboard('{Shift>}J{/Shift}')
    await expect(args.onSelect).toHaveBeenLastCalledWith('inner', 'p1-a')
    await selected('Shell')
    await userEvent.keyboard('{Shift>}J{/Shift}')
    await expect(press(panel, 'J', shift).defaultPrevented).toBe(true)
    await expect(args.onSelect).toHaveBeenCalledTimes(2)

    await userEvent.keyboard('{Shift>}L{/Shift}')
    await expect(args.onSelect).toHaveBeenLastCalledWith('outer', 'p2')
    await selected('Project two')
    await userEvent.keyboard('{Shift>}L{/Shift}')
    await expect(args.onSelect).toHaveBeenLastCalledWith('outer', 'p3')
    await userEvent.keyboard('{Shift>}L{/Shift}')
    await expect(args.onSelect).toHaveBeenCalledTimes(4)
    await expect(press(panel, 'L', shift).defaultPrevented).toBe(true)
    await userEvent.keyboard('{Shift>}H{/Shift}')
    await expect(args.onSelect).toHaveBeenLastCalledWith('outer', 'p2')
    await userEvent.keyboard('{Shift>}H{/Shift}')
    await expect(args.onSelect).toHaveBeenLastCalledWith('outer', 'p1')
    await userEvent.keyboard('{Shift>}H{/Shift}')
    await expect(press(panel, 'H', shift).defaultPrevented).toBe(true)
    await expect(args.onSelect).toHaveBeenCalledTimes(6)
    await selected('Project one')
    await expect(panel).toHaveFocus()
  }
}

// RTC-19 — with `wrap`, next, previous and move commands continue from the other end.
export const WrapsAtRowEnds: Story = {
  args: { wrap: true, onReorder: fn() },
  play: async ({ args, canvas, userEvent }) => {
    canvas.getByRole('tabpanel').focus()
    await userEvent.keyboard('{Shift>}J{/Shift}')
    await expect(args.onSelect).toHaveBeenLastCalledWith('inner', 'p1-b')
    await userEvent.keyboard('{Shift>}K{/Shift}')
    await expect(args.onSelect).toHaveBeenLastCalledWith('inner', 'p1-a')
    await userEvent.keyboard('{Control>}j{/Control}')
    await expect(args.onReorder).toHaveBeenLastCalledWith('inner', 'p1-a', 1)
    await userEvent.keyboard('{Control>}k{/Control}')
    await expect(args.onReorder).toHaveBeenLastCalledWith('inner', 'p1-a', 0)

    await userEvent.keyboard('{Control>}h{/Control}')
    await expect(args.onReorder).toHaveBeenLastCalledWith('outer', 'p1', 2)
    await userEvent.keyboard('{Control>}l{/Control}')
    await expect(args.onReorder).toHaveBeenLastCalledWith('outer', 'p1', 0)
    await userEvent.keyboard('{Shift>}H{/Shift}')
    await expect(args.onSelect).toHaveBeenLastCalledWith('outer', 'p3')
    await userEvent.keyboard('{Shift>}L{/Shift}')
    await expect(args.onSelect).toHaveBeenLastCalledWith('outer', 'p1')
  }
}

// RTC-19 — in a row of one tab, `wrap` lands on the same tab: nothing is reported, the key is
// prevented.
export const WrapInSingleTabRow: Story = {
  args: { wrap: true, selectedOuterId: 'p2', selectedInnerId: 'p2-a', onReorder: fn() },
  play: async ({ args, canvas }) => {
    const panel = canvas.getByRole('tabpanel')
    panel.focus()
    await expect(press(panel, 'K', shift).defaultPrevented).toBe(true)
    await expect(press(panel, 'J', shift).defaultPrevented).toBe(true)
    await expect(press(panel, 'k', ctrl).defaultPrevented).toBe(true)
    await expect(press(panel, 'j', ctrl).defaultPrevented).toBe(true)
    await expect(args.onSelect).not.toHaveBeenCalled()
    await expect(args.onReorder).not.toHaveBeenCalled()
  }
}

// RTC-20 — with no inner tabs the inner commands do nothing and are not prevented.
export const InnerCommandsWithoutInnerTabs: Story = {
  args: { selectedOuterId: 'p3', selectedInnerId: null, onReorder: fn() },
  play: async ({ args, canvas }) => {
    const panel = canvas.getByRole('tabpanel')
    panel.focus()
    await expect(press(panel, 'K', shift).defaultPrevented).toBe(false)
    await expect(press(panel, 'J', shift).defaultPrevented).toBe(false)
    await expect(press(panel, 'k', ctrl).defaultPrevented).toBe(false)
    await expect(press(panel, 'j', ctrl).defaultPrevented).toBe(false)
    await expect(args.onSelect).not.toHaveBeenCalled()
    await expect(args.onReorder).not.toHaveBeenCalled()
  }
}

// RTC-20 — an inner row without a selected tab: the inner commands, close and add have nothing to
// act on.
export const CommandsWithoutSelection: Story = {
  args: { selectedInnerId: null, onReorder: fn() },
  play: async ({ args, canvas }) => {
    const panel = canvas.getByRole('tabpanel')
    panel.focus()
    await expect(press(panel, 'K', shift).defaultPrevented).toBe(false)
    await expect(press(panel, 'k', ctrl).defaultPrevented).toBe(false)
    await expect(press(panel, 'Delete').defaultPrevented).toBe(false)
    await expect(press(panel, 'Insert').defaultPrevented).toBe(false)
    await expect(args.onSelect).not.toHaveBeenCalled()
    await expect(args.onReorder).not.toHaveBeenCalled()
    await expect(args.onClose).not.toHaveBeenCalled()
    await expect(args.onAdd).not.toHaveBeenCalled()
  }
}

// RTC-5 — an element in the panel that carries data-normal-mode has its keys handled; an unmarked
// input keeps them, even inside a marked element.
export const KeysFromPanelContent: Story = {
  args: {
    children: (
      <>
        <div data-normal-mode="" tabIndex={0} role="group" aria-label="Marked">
          <input aria-label="Inside marked" />
        </div>
        <input aria-label="Notes" />
      </>
    )
  },
  play: async ({ args, canvas, userEvent }) => {
    for (const name of ['Notes', 'Inside marked']) {
      const input = canvas.getByLabelText(name)
      await userEvent.click(input)
      await userEvent.keyboard('{Shift>}L{/Shift}')
      await expect(input).toHaveValue('L')
      await expect(press(input, 'L', shift).defaultPrevented).toBe(false)
      await expect(press(input, 'Delete').defaultPrevented).toBe(false)
    }
    await expect(args.onSelect).not.toHaveBeenCalled()
    await expect(args.onClose).not.toHaveBeenCalled()

    const marked = canvas.getByRole('group', { name: 'Marked' })
    marked.focus()
    await userEvent.keyboard('{Shift>}L{/Shift}')
    await expect(args.onSelect).toHaveBeenCalledTimes(1)
    await expect(args.onSelect).toHaveBeenCalledWith('outer', 'p2')
    await expect(marked).toHaveFocus()
    await expect(press(marked, 'L', shift).defaultPrevented).toBe(true)
  }
}

// RTC-12 — a press on a tab, a close or add button, or the row itself acts without moving focus.
export const PointerLeavesFocus: Story = {
  args: { children: <input aria-label="Notes" /> },
  play: async ({ args, canvas, userEvent }) => {
    const input = canvas.getByLabelText('Notes')
    await userEvent.click(input)
    await userEvent.click(canvas.getByRole('tab', { name: 'Editor' }))
    await expect(args.onSelect).toHaveBeenLastCalledWith('inner', 'p1-b')
    await expect(input).toHaveFocus()
    await userEvent.click(canvas.getByRole('button', { name: 'Close Editor' }))
    await expect(args.onClose).toHaveBeenLastCalledWith('inner', 'p1-b')
    await expect(input).toHaveFocus()
    await userEvent.click(canvas.getByRole('button', { name: 'Add tab to Projects' }))
    await expect(args.onAdd).toHaveBeenLastCalledWith('outer')
    await expect(input).toHaveFocus()
    await userEvent.click(canvas.getByRole('tablist', { name: 'Projects' }))
    await expect(input).toHaveFocus()
  }
}

// RTC-12 — Tab reaches the panel first and then leaves: no tab, close or add button is a tab stop.
export const PanelIsTheOnlyTabStop: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const panel = canvas.getByRole('tabpanel')
    await userEvent.tab()
    await expect(panel).toHaveFocus()
    await userEvent.tab()
    await expect(panel).not.toHaveFocus()
    await expect(
      canvasElement.querySelector('.tab-control')?.contains(document.activeElement)
    ).toBe(false)
    for (const el of canvasElement.querySelectorAll<HTMLElement>('.tab-control__list, button')) {
      await expect(el.tabIndex).toBe(-1)
    }
  }
}

// RTC-6 — the close button closes the tab.
export const ClosesByButton: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Close Shell' }))
    await expect(args.onClose).toHaveBeenCalledWith('inner', 'p1-a')
    await expect(canvas.queryByRole('tab', { name: 'Shell' })).toBeNull()
  }
}

// RTC-6, RTC-12 — Delete closes the active tab: the selected inner tab, or the selected outer tab
// once it has no inner tabs. The control itself selects nothing and focus stays on the panel.
export const ClosesByKey: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const panel = canvas.getByRole('tabpanel')
    panel.focus()
    await userEvent.keyboard('{Delete}')
    await expect(args.onClose).toHaveBeenLastCalledWith('inner', 'p1-a')
    await expect(canvas.queryByRole('tab', { name: 'Shell' })).toBeNull()
    await userEvent.keyboard('{Delete}')
    await expect(args.onClose).toHaveBeenLastCalledWith('inner', 'p1-b')
    await expect(press(panel, 'Delete').defaultPrevented).toBe(true)
    await expect(args.onClose).toHaveBeenLastCalledWith('outer', 'p1')
    await expect(args.onClose).toHaveBeenCalledTimes(3)
    await expect(args.onSelect).not.toHaveBeenCalled()
    await expect(panel).toHaveFocus()
  }
}

// RTC-6, RTC-20 — a non-closable tab has no close button and Delete is left alone.
export const NoCloseWhenNotClosable: Story = {
  args: { selectedOuterId: 'p3', selectedInnerId: null },
  play: async ({ args, canvas }) => {
    await expect(canvas.queryByRole('button', { name: 'Close Project three' })).toBeNull()
    const panel = canvas.getByRole('tabpanel')
    panel.focus()
    await expect(press(panel, 'Delete').defaultPrevented).toBe(false)
    await expect(args.onClose).not.toHaveBeenCalled()
  }
}

// RTC-6, RTC-20 — without onClose a closable tab has no close button and Delete is left alone.
export const NoCloseWithoutCallback: Story = {
  args: { onClose: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: /^Close/ })).toBeNull()
    await expect(press(canvas.getByRole('tabpanel'), 'Delete').defaultPrevented).toBe(false)
  }
}

// RTC-7 — the add button adds at its level.
export const AddsByButton: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Add tab to Views' }))
    await expect(args.onAdd).toHaveBeenCalledWith('inner')
    await expect(canvas.getByRole('tab', { name: 'New tab' })).toBeInTheDocument()
  }
}

// RTC-7 — Insert adds at the level of the active tab.
export const AddsByKey: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const panel = canvas.getByRole('tabpanel')
    panel.focus()
    await userEvent.keyboard('{Insert}')
    await expect(args.onAdd).toHaveBeenLastCalledWith('inner')
    await userEvent.click(canvas.getByRole('tab', { name: 'Project three' }))
    await expect(press(panel, 'Insert').defaultPrevented).toBe(true)
    await expect(args.onAdd).toHaveBeenLastCalledWith('outer')
    await expect(args.onAdd).toHaveBeenCalledTimes(2)
    await expect(panel).toHaveFocus()
  }
}

// RTC-7, RTC-20 — without onAdd there is no add button and Insert is left alone.
export const NoAddWithoutCallback: Story = {
  args: { onAdd: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: /^Add tab/ })).toBeNull()
    await expect(press(canvas.getByRole('tabpanel'), 'Insert').defaultPrevented).toBe(false)
  }
}

// RTC-8 — a custom keymap: a rebound command works, its replaced default does not, an empty binding
// disables, and an unbound key is not prevented.
export const CustomKeymap: Story = {
  args: { keymap: { nextOuter: ['d'], close: [], add: ['Ctrl+n'] } },
  play: async ({ args, canvas, userEvent }) => {
    const panel = canvas.getByRole('tabpanel')
    panel.focus()
    await userEvent.keyboard('d')
    await expect(args.onSelect).toHaveBeenLastCalledWith('outer', 'p2')
    await expect(press(panel, 'L', shift).defaultPrevented).toBe(false)
    await expect(args.onSelect).toHaveBeenCalledTimes(1)
    await userEvent.keyboard('{Shift>}H{/Shift}')
    await expect(args.onSelect).toHaveBeenLastCalledWith('outer', 'p1')

    await userEvent.keyboard('{Control>}n{/Control}')
    await expect(args.onAdd).toHaveBeenCalledWith('inner')

    await expect(press(panel, 'Delete').defaultPrevented).toBe(false)
    await expect(args.onClose).not.toHaveBeenCalled()
    await expect(press(panel, 'x').defaultPrevented).toBe(false)
    await expect(press(panel, 'ArrowRight').defaultPrevented).toBe(false)
  }
}

// RTC-12 — roles, names and states; the panel is the tab stop.
export const AriaRolesAndStates: Story = {
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole('tablist', { name: 'Projects' })).toBeInTheDocument()
    await expect(canvas.getByRole('tablist', { name: 'Views' })).toBeInTheDocument()
    const shell = canvas.getByRole('tab', { name: 'Shell' })
    const panel = canvas.getByRole('tabpanel')
    await expect(shell).toHaveAttribute('aria-selected', 'true')
    await expect(shell).toHaveAttribute('aria-controls', panel.id)
    await expect(panel).toHaveAccessibleName('Shell')
    await expect(canvas.getByRole('tab', { name: 'Editor' })).toHaveAttribute(
      'aria-selected',
      'false'
    )
    await expect(panel).toHaveAttribute('tabindex', '0')
    await userEvent.click(canvas.getByRole('tab', { name: 'Project three' }))
    await expect(canvas.getByRole('tabpanel')).toHaveAccessibleName('Project three')
  }
}

// RTC-5 — a control nested in the panel handles its own keys; the outer one leaves them alone.
const nestedSelect = fn()

export const NestedControl: Story = {
  args: {
    children: (
      <TabControl
        tabs={[
          { id: 'n1', label: 'Nested A', tabs: [] },
          { id: 'n2', label: 'Nested B', tabs: [] }
        ]}
        selectedOuterId="n1"
        selectedInnerId={null}
        outerLabel="Nested outer"
        innerLabel="Nested inner"
        onSelect={nestedSelect}
      >
        <div data-normal-mode="" tabIndex={0} role="group" aria-label="Nested marked" />
      </TabControl>
    )
  },
  play: async ({ args, canvas, userEvent }) => {
    nestedSelect.mockClear()
    canvas.getByRole('tabpanel', { name: 'Nested A' }).focus()
    await userEvent.keyboard('{Shift>}L{/Shift}')
    await expect(nestedSelect).toHaveBeenCalledWith('outer', 'n2')
    canvas.getByRole('group', { name: 'Nested marked' }).focus()
    await userEvent.keyboard('{Shift>}L{/Shift}')
    await expect(nestedSelect).toHaveBeenCalledTimes(2)
    await expect(args.onSelect).not.toHaveBeenCalled()
  }
}

// Wraps the story in a class whose rules only set the documented CSS contract properties.
function withCss(className: string, css: string, width = 'auto'): Decorator {
  return function CssDecorator(Story) {
    return (
      <>
        <style>{`.${className} { height: 320px; width: ${width}; ${css} } .${className} > .tab-control { height: 100%; }`}</style>
        <div className={className}>
          <Story />
        </div>
      </>
    )
  }
}

const rectOf = (el: HTMLElement): DOMRect => el.getBoundingClientRect()

// RTC-3, RTC-9, RTC-10 — outer row vertical on the left, inner row horizontal on top; the keys keep
// their meaning.
export const LayoutOuterLeft: Story = {
  decorators: [
    withCss(
      'layout-outer-left',
      `--tab-control-areas: 'outer inner' 'outer panel'; --tab-control-columns: auto 1fr;
       --tab-control-rows: auto 1fr; --tab-control-outer-orientation: vertical;`
    )
  ],
  play: async ({ args, canvas, userEvent }) => {
    const outer = canvas.getByRole('tablist', { name: 'Projects' })
    const inner = canvas.getByRole('tablist', { name: 'Views' })
    const panel = canvas.getByRole('tabpanel')
    await expect(rectOf(outer).right).toBeLessThanOrEqual(rectOf(panel).left + 1)
    await expect(rectOf(outer).right).toBeLessThanOrEqual(rectOf(inner).left + 1)
    await expect(rectOf(inner).bottom).toBeLessThanOrEqual(rectOf(panel).top + 1)
    await expect(outer).toHaveAttribute('aria-orientation', 'vertical')
    await expect(inner).toHaveAttribute('aria-orientation', 'horizontal')

    canvas.getByRole('tabpanel').focus()
    await userEvent.keyboard('{Shift>}L{/Shift}')
    await expect(args.onSelect).toHaveBeenLastCalledWith('outer', 'p2')
    await userEvent.keyboard('{Shift>}H{/Shift}')
    await expect(args.onSelect).toHaveBeenLastCalledWith('outer', 'p1')
    await userEvent.keyboard('{Shift>}K{/Shift}')
    await expect(args.onSelect).toHaveBeenLastCalledWith('inner', 'p1-b')
  }
}

// RTC-9, RTC-10 — both rows below the panel.
export const LayoutRowsAtBottom: Story = {
  decorators: [
    withCss(
      'layout-bottom',
      `--tab-control-areas: 'panel' 'outer' 'inner'; --tab-control-rows: 1fr auto auto;`
    )
  ],
  play: async ({ canvas }) => {
    const outer = canvas.getByRole('tablist', { name: 'Projects' })
    const inner = canvas.getByRole('tablist', { name: 'Views' })
    const panel = canvas.getByRole('tabpanel')
    await expect(rectOf(panel).bottom).toBeLessThanOrEqual(rectOf(outer).top + 1)
    await expect(rectOf(outer).bottom).toBeLessThanOrEqual(rectOf(inner).top + 1)
    await expect(outer).toHaveAttribute('aria-orientation', 'horizontal')
    await expect(inner).toHaveAttribute('aria-orientation', 'horizontal')
  }
}

// RTC-9, RTC-10 — both rows vertical, side by side, left of the panel.
export const LayoutBothVertical: Story = {
  decorators: [
    withCss(
      'layout-both-vertical',
      `--tab-control-areas: 'outer inner panel'; --tab-control-columns: auto auto 1fr;
       --tab-control-rows: 1fr; --tab-control-outer-orientation: vertical;
       --tab-control-inner-orientation: vertical;`
    )
  ],
  play: async ({ canvas }) => {
    const outer = canvas.getByRole('tablist', { name: 'Projects' })
    const inner = canvas.getByRole('tablist', { name: 'Views' })
    const panel = canvas.getByRole('tabpanel')
    await expect(rectOf(outer).right).toBeLessThanOrEqual(rectOf(inner).left + 1)
    await expect(rectOf(inner).right).toBeLessThanOrEqual(rectOf(panel).left + 1)
    await expect(outer).toHaveAttribute('aria-orientation', 'vertical')
    await expect(inner).toHaveAttribute('aria-orientation', 'vertical')
  }
}

// RTC-11 — in the dark theme the selected tab takes its colours from the dark tokens:
// --color-text #e8eaed (rgb(232, 234, 237)), --color-surface #1f242a (rgb(31, 36, 42)).
export const DarkThemeSelectedTab: Story = {
  globals: { theme: 'dark' },
  play: async ({ canvas }) => {
    const tab = canvas.getByRole('tab', { name: 'Project one' })
    await expect(getComputedStyle(tab).color).toBe('rgb(232, 234, 237)')
    await expect(getComputedStyle(tab.parentElement as HTMLElement).backgroundColor).toBe(
      'rgb(31, 36, 42)'
    )
  }
}

// RTC-11 — a consumer overrides the theming custom properties without touching a rule.
export const ThemeOverride: Story = {
  decorators: [
    withCss(
      'theme-override',
      `--tab-control-indicator: rgb(255, 0, 0); --tab-control-selected-bg: rgb(200, 235, 200);`
    )
  ],
  play: async ({ canvas }) => {
    const tab = canvas.getByRole('tab', { name: 'Project one' })
    await expect(getComputedStyle(tab.parentElement as HTMLElement).backgroundColor).toBe(
      'rgb(200, 235, 200)'
    )
    await expect(getComputedStyle(tab).boxShadow).toContain('rgb(255, 0, 0)')
  }
}

// RTC-1 — no tabs at all: both rows are empty and the panel still renders.
export const NoTabs: Story = {
  args: { tabs: [], selectedOuterId: null, selectedInnerId: null },
  play: async ({ canvas }) => {
    await expect(canvas.queryAllByRole('tab')).toHaveLength(0)
    await expect(canvas.getByRole('tabpanel')).toBeInTheDocument()
  }
}

// RTC-1 — an outer tab with no inner tabs labels the panel and shows an empty inner row.
export const OuterTabWithoutInnerTabs: Story = {
  args: { selectedOuterId: 'p3', selectedInnerId: null },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('tabpanel')).toHaveAccessibleName('Project three')
    await expect(
      canvas.getByRole('tablist', { name: 'Views' }).querySelectorAll('[role=tab]')
    ).toHaveLength(0)
  }
}

// RTC-21 — a row that does not fit scrolls, and
// selecting a tab scrolls it into view in its row, in both directions.
export const OverflowingRow: Story = {
  args: {
    tabs: Array.from({ length: 30 }, (_, i) => ({
      id: `t${i}`,
      label: `Tab number ${i}`,
      tabs: []
    })),
    wrap: true,
    selectedOuterId: 't0',
    selectedInnerId: null
  },
  decorators: [withCss('overflow-row', '', '320px')],
  parameters: {
    a11y: {
      config: {
        rules: [
          { id: 'aria-required-children', enabled: false },
          // Rows never take focus by design (RTC-12); the keyboard scrolls one by selecting a tab.
          { id: 'scrollable-region-focusable', enabled: false }
        ]
      }
    }
  },
  play: async ({ canvas, userEvent }) => {
    const list = canvas.getByRole('tablist', { name: 'Projects' })
    await expect(list.scrollWidth).toBeGreaterThan(list.clientWidth)
    canvas.getByRole('tabpanel').focus()
    await userEvent.keyboard('{Shift>}H{/Shift}')
    const last = canvas.getByRole('tab', { name: 'Tab number 29' })
    await expect(last).toHaveAttribute('aria-selected', 'true')
    await expect(rectOf(last).right).toBeLessThanOrEqual(rectOf(list).right + 1)
    await expect(list.scrollLeft).toBeGreaterThan(0)
    await userEvent.keyboard('{Shift>}L{/Shift}')
    const first = canvas.getByRole('tab', { name: 'Tab number 0' })
    await expect(rectOf(first).left).toBeGreaterThanOrEqual(rectOf(list).left - 1)
  }
}

// RTC-21 — the same for an inner row made vertical by CSS; a re-render that leaves the selection alone
// leaves the row where the user scrolled it.
export const OverflowingInnerRowVertical: Story = {
  args: {
    wrap: true,
    tabs: [
      {
        id: 'p1',
        label: 'Project one',
        tabs: Array.from({ length: 30 }, (_, i) => ({ id: `v${i}`, label: `View number ${i}` }))
      }
    ],
    selectedOuterId: 'p1',
    selectedInnerId: 'v0'
  },
  decorators: [
    withCss(
      'overflow-inner-vertical',
      `--tab-control-areas: 'outer inner panel'; --tab-control-columns: auto auto 1fr;
       --tab-control-rows: 1fr; --tab-control-inner-orientation: vertical;`
    )
  ],
  parameters: OverflowingRow.parameters,
  play: async ({ args, canvas, userEvent }) => {
    const list = canvas.getByRole('tablist', { name: 'Views' })
    const shows = async (name: string): Promise<void> => {
      const tab = canvas.getByRole('tab', { name })
      await expect(tab).toHaveAttribute('aria-selected', 'true')
      await expect(rectOf(tab).top).toBeGreaterThanOrEqual(rectOf(list).top - 1)
      await expect(rectOf(tab).bottom).toBeLessThanOrEqual(rectOf(list).bottom + 1)
    }
    await expect(list.scrollHeight).toBeGreaterThan(list.clientHeight)
    canvas.getByRole('tabpanel').focus()
    await userEvent.keyboard('{Shift>}J{/Shift}')
    await shows('View number 29')
    await userEvent.keyboard('{Shift>}K{/Shift}')
    await shows('View number 0')

    list.scrollTop = 200
    await expect(list.scrollTop).toBe(200)
    await userEvent.click(canvas.getByRole('button', { name: 'Add tab to Projects' }))
    await expect(args.onAdd).toHaveBeenCalledWith('outer')
    await expect(canvas.getByRole('tab', { name: 'New tab' })).toBeInTheDocument()
    await expect(list.scrollTop).toBe(200)
  }
}

// Labels of a row's tabs in rendered order.
const orderOf = (list: HTMLElement): string[] =>
  [...list.querySelectorAll('[role=tab]')].map((t) => t.textContent ?? '')

const liveRegion = (root: HTMLElement): HTMLElement =>
  root.querySelector('[aria-live="polite"]') as HTMLElement

// Presses on a tab, moves past the drag threshold, then to `to` on the row's axis, and releases.
async function dragTab(
  userEvent: Pick<UserEventObject, 'pointer'>,
  tab: HTMLElement,
  to: number,
  axis: 'x' | 'y' = 'x'
): Promise<void> {
  const r = tab.getBoundingClientRect()
  const start = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }
  const key = axis === 'x' ? 'clientX' : 'clientY'
  const step = to > start[key] ? 10 : -10
  await userEvent.pointer([
    { keys: '[MouseLeft>]', target: tab, coords: start },
    { target: tab, coords: { ...start, [key]: start[key] + step } },
    { target: tab, coords: { ...start, [key]: to } },
    { keys: '[/MouseLeft]', target: tab, coords: { ...start, [key]: to } }
  ])
}

// RTC-14, RTC-19, RTC-12 — Ctrl+h/l and Ctrl+j/k move the selected tab of the outer and inner row,
// stop at both ends (where the key is still prevented) and leave focus on the panel.
export const ReordersByKey: Story = {
  args: { onReorder: fn() },
  play: async ({ args, canvas, userEvent }) => {
    const outer = canvas.getByRole('tablist', { name: 'Projects' })
    const inner = canvas.getByRole('tablist', { name: 'Views' })
    const panel = canvas.getByRole('tabpanel')
    panel.focus()
    await userEvent.keyboard('{Control>}l{/Control}')
    await expect(args.onReorder).toHaveBeenLastCalledWith('outer', 'p1', 1)
    await expect(orderOf(outer)).toEqual(['Project two', 'Project one', 'Project three'])
    await userEvent.keyboard('{Control>}l{/Control}')
    await expect(orderOf(outer)).toEqual(['Project two', 'Project three', 'Project one'])
    await expect(press(panel, 'l', ctrl).defaultPrevented).toBe(true)
    await expect(args.onReorder).toHaveBeenCalledTimes(2)
    await userEvent.keyboard('{Control>}h{/Control}')
    await expect(args.onReorder).toHaveBeenLastCalledWith('outer', 'p1', 1)
    await userEvent.keyboard('{Control>}h{/Control}')
    await expect(orderOf(outer)).toEqual(['Project one', 'Project two', 'Project three'])
    await expect(press(panel, 'h', ctrl).defaultPrevented).toBe(true)
    await expect(args.onReorder).toHaveBeenCalledTimes(4)

    await userEvent.keyboard('{Control>}k{/Control}')
    await expect(args.onReorder).toHaveBeenLastCalledWith('inner', 'p1-a', 1)
    await expect(orderOf(inner)).toEqual(['Editor', 'Shell'])
    await expect(press(panel, 'k', ctrl).defaultPrevented).toBe(true)
    await expect(args.onReorder).toHaveBeenCalledTimes(5)
    await userEvent.keyboard('{Control>}j{/Control}')
    await expect(args.onReorder).toHaveBeenLastCalledWith('inner', 'p1-a', 0)
    await expect(orderOf(inner)).toEqual(['Shell', 'Editor'])
    await expect(press(panel, 'j', ctrl).defaultPrevented).toBe(true)
    await expect(args.onReorder).toHaveBeenCalledTimes(6)
    await expect(args.onSelect).not.toHaveBeenCalled()
    await expect(panel).toHaveFocus()
  }
}

// RTC-8, RTC-14 — remapped move chords work, replaced defaults do not, and an empty binding disables.
export const ReorderKeymapRemapped: Story = {
  args: {
    onReorder: fn(),
    keymap: { moveOuterNext: ['Ctrl+ArrowRight'], moveOuterPrevious: [] }
  },
  play: async ({ args, canvas, userEvent }) => {
    const outer = canvas.getByRole('tablist', { name: 'Projects' })
    const panel = canvas.getByRole('tabpanel')
    panel.focus()
    await expect(press(panel, 'l', ctrl).defaultPrevented).toBe(false)
    await expect(args.onReorder).not.toHaveBeenCalled()
    await userEvent.keyboard('{Control>}{ArrowRight}{/Control}')
    await expect(args.onReorder).toHaveBeenLastCalledWith('outer', 'p1', 1)
    await expect(orderOf(outer)).toEqual(['Project two', 'Project one', 'Project three'])
    await expect(press(panel, 'h', ctrl).defaultPrevented).toBe(false)
    await expect(args.onReorder).toHaveBeenCalledTimes(1)
  }
}

// RTC-14, RTC-20 — without onReorder a move chord neither reorders nor is prevented.
export const NoReorderWithoutCallback: Story = {
  play: async ({ canvas }) => {
    const outer = canvas.getByRole('tablist', { name: 'Projects' })
    const panel = canvas.getByRole('tabpanel')
    panel.focus()
    await expect(press(panel, 'l', ctrl).defaultPrevented).toBe(false)
    await expect(press(panel, 'k', ctrl).defaultPrevented).toBe(false)
    await expect(orderOf(outer)).toEqual(['Project one', 'Project two', 'Project three'])
  }
}

// RTC-15 — dragging a tab in a horizontal row drops it into the gap under the pointer, forwards
// and backwards, without selecting it or moving focus.
export const ReordersByDrag: Story = {
  args: { onReorder: fn() },
  play: async ({ args, canvas, userEvent }) => {
    const outer = canvas.getByRole('tablist', { name: 'Projects' })
    const tab = (name: string): HTMLElement => canvas.getByRole('tab', { name })
    const item = (name: string): DOMRect => rectOf(tab(name).parentElement as HTMLElement)
    const panel = canvas.getByRole('tabpanel')
    panel.focus()
    await dragTab(userEvent, tab('Project one'), item('Project three').left + 1)
    await expect(args.onReorder).toHaveBeenLastCalledWith('outer', 'p1', 1)
    await expect(orderOf(outer)).toEqual(['Project two', 'Project one', 'Project three'])
    await expect(panel).toHaveFocus()
    await dragTab(userEvent, tab('Project one'), item('Project three').right + 20)
    await expect(args.onReorder).toHaveBeenLastCalledWith('outer', 'p1', 2)
    await expect(orderOf(outer)).toEqual(['Project two', 'Project three', 'Project one'])
    await dragTab(userEvent, tab('Project one'), item('Project two').left - 20)
    await expect(args.onReorder).toHaveBeenLastCalledWith('outer', 'p1', 0)
    await expect(orderOf(outer)).toEqual(['Project one', 'Project two', 'Project three'])
    await expect(args.onSelect).not.toHaveBeenCalled()
  }
}

// RTC-15 — in a row made vertical by CSS alone the drop follows the pointer's vertical position.
export const ReordersByDragVertical: Story = {
  args: { onReorder: fn() },
  decorators: [
    withCss(
      'reorder-drag-vertical',
      `--tab-control-areas: 'outer inner' 'outer panel'; --tab-control-columns: auto 1fr;
       --tab-control-rows: auto 1fr; --tab-control-outer-orientation: vertical;`
    )
  ],
  play: async ({ args, canvas, userEvent }) => {
    const outer = canvas.getByRole('tablist', { name: 'Projects' })
    const tab = (name: string): HTMLElement => canvas.getByRole('tab', { name })
    const item = (name: string): DOMRect => rectOf(tab(name).parentElement as HTMLElement)
    await dragTab(userEvent, tab('Project one'), item('Project three').bottom + 20, 'y')
    await expect(args.onReorder).toHaveBeenLastCalledWith('outer', 'p1', 2)
    await expect(orderOf(outer)).toEqual(['Project two', 'Project three', 'Project one'])
    await dragTab(userEvent, tab('Project one'), item('Project three').top + 1, 'y')
    await expect(args.onReorder).toHaveBeenLastCalledWith('outer', 'p1', 1)
    await expect(orderOf(outer)).toEqual(['Project two', 'Project one', 'Project three'])
    await expect(args.onSelect).not.toHaveBeenCalled()
  }
}

// RTC-15 — a drop where the index would not change reports nothing.
export const DropInPlace: Story = {
  args: { onReorder: fn() },
  play: async ({ args, canvas, userEvent }) => {
    const outer = canvas.getByRole('tablist', { name: 'Projects' })
    const two = canvas.getByRole('tab', { name: 'Project two' })
    const r = rectOf(two.parentElement as HTMLElement)
    await dragTab(userEvent, two, r.right - 2)
    await dragTab(userEvent, two, r.left + 2)
    await expect(args.onReorder).not.toHaveBeenCalled()
    await expect(args.onSelect).not.toHaveBeenCalled()
    await expect(orderOf(outer)).toEqual(['Project one', 'Project two', 'Project three'])
  }
}

// RTC-15 — a press and release that moves less than the threshold is still a click and selects.
export const ClickUnderThreshold: Story = {
  args: { onReorder: fn() },
  play: async ({ args, canvas, userEvent }) => {
    const two = canvas.getByRole('tab', { name: 'Project two' })
    const r = two.getBoundingClientRect()
    const at = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }
    await userEvent.pointer([
      { keys: '[MouseLeft>]', target: two, coords: at },
      { target: two, coords: { ...at, clientX: at.clientX + 2 } },
      { keys: '[/MouseLeft]', target: two, coords: { ...at, clientX: at.clientX + 2 } }
    ])
    await expect(args.onSelect).toHaveBeenCalledWith('outer', 'p2')
    await expect(args.onReorder).not.toHaveBeenCalled()
  }
}

// RTC-16 — Escape mid-drag ends the drag, reports nothing and leaves the order unchanged.
export const EscapeCancelsDrag: Story = {
  args: { onReorder: fn() },
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    const outer = canvas.getByRole('tablist', { name: 'Projects' })
    const one = canvas.getByRole('tab', { name: 'Project one' })
    const r = one.getBoundingClientRect()
    const at = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }
    const far = rectOf(canvas.getByRole('tab', { name: 'Project three' })).right + 20
    await userEvent.pointer([
      { keys: '[MouseLeft>]', target: one, coords: at },
      { target: one, coords: { ...at, clientX: at.clientX + 10 } },
      { target: one, coords: { ...at, clientX: far } }
    ])
    await expect(canvasElement.querySelector('[data-dragging="true"]')).not.toBeNull()
    await expect(canvasElement.querySelector('.tab-control__drop-indicator')).not.toBeNull()
    await userEvent.keyboard('{Escape}')
    await expect(canvasElement.querySelector('[data-dragging="true"]')).toBeNull()
    await expect(canvasElement.querySelector('.tab-control__drop-indicator')).toBeNull()
    await userEvent.pointer({ keys: '[/MouseLeft]', target: one, coords: { ...at, clientX: far } })
    await expect(args.onReorder).not.toHaveBeenCalled()
    await expect(args.onSelect).not.toHaveBeenCalled()
    await expect(orderOf(outer)).toEqual(['Project one', 'Project two', 'Project three'])
  }
}

// RTC-18 — a completed move is announced with the default wording.
export const AnnouncesMove: Story = {
  args: { onReorder: fn() },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(liveRegion(canvasElement)).toHaveTextContent('')
    canvas.getByRole('tabpanel').focus()
    await userEvent.keyboard('{Control>}l{/Control}')
    await expect(liveRegion(canvasElement)).toHaveTextContent(
      'Moved Project one to position 2 of 3'
    )
  }
}

// RTC-18 — announceMove supplies the wording.
export const AnnouncesMoveCustom: Story = {
  args: {
    selectedInnerId: 'p1-b',
    onReorder: fn(),
    announceMove: (label: string, position: number, total: number) =>
      `${label} is now ${position}/${total}`
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    canvas.getByRole('tabpanel').focus()
    await userEvent.keyboard('{Control>}j{/Control}')
    await expect(liveRegion(canvasElement)).toHaveTextContent('Editor is now 1/2')
  }
}

// RTC-18 — moving back and forth announces each move again, even when the text repeats.
export const AnnouncesRepeatedMove: Story = {
  args: { selectedOuterId: 'p2', selectedInnerId: 'p2-a', onReorder: fn() },
  play: async ({ canvas, canvasElement, userEvent }) => {
    canvas.getByRole('tabpanel').focus()
    await userEvent.keyboard('{Control>}l{/Control}')
    const first = liveRegion(canvasElement).firstElementChild
    await expect(liveRegion(canvasElement)).toHaveTextContent(
      'Moved Project two to position 3 of 3'
    )
    await userEvent.keyboard('{Control>}h{/Control}')
    await userEvent.keyboard('{Control>}l{/Control}')
    await expect(liveRegion(canvasElement)).toHaveTextContent(
      'Moved Project two to position 3 of 3'
    )
    await expect(liveRegion(canvasElement).firstElementChild).not.toBe(first)
  }
}

// RTC-18 — a parent that does not apply the move gets no announcement.
export const IgnoredMoveNotAnnounced: Story = {
  args: { onReorder: fn() },
  render: (args) => <TabControl {...args} />,
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    canvas.getByRole('tabpanel').focus()
    await userEvent.keyboard('{Control>}l{/Control}')
    await expect(args.onReorder).toHaveBeenCalledWith('outer', 'p1', 1)
    await expect(liveRegion(canvasElement)).toHaveTextContent('')
  }
}

// RTC-18 — a parent that applies the move later (a store, IPC) after an unrelated render still gets
// the announcement.
function Deferred(props: TabControlProps): JSX.Element {
  const [tabs, setTabs] = useState(props.tabs)
  const [tick, setTick] = useState(0)
  return (
    <TabControl
      {...props}
      tabs={tabs}
      className={`tick-${tick}`}
      onReorder={(level, id, toIndex) => {
        props.onReorder?.(level, id, toIndex)
        setTick((n) => n + 1)
        setTimeout(() => {
          const ids = moveItem(
            tabs.map((t) => t.id),
            id,
            toIndex
          )
          setTabs(ids.map((i) => tabs.find((t) => t.id === i) as OuterTab))
        }, 50)
      }}
    />
  )
}

export const DeferredParentApply: Story = {
  args: { onReorder: fn() },
  render: (args) => <Deferred {...args} />,
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    const outer = canvas.getByRole('tablist', { name: 'Projects' })
    canvas.getByRole('tabpanel').focus()
    await userEvent.keyboard('{Control>}l{/Control}')
    await expect(args.onReorder).toHaveBeenCalledWith('outer', 'p1', 1)
    await expect(liveRegion(canvasElement)).toHaveTextContent('')
    await waitFor(() =>
      expect(orderOf(outer)).toEqual(['Project two', 'Project one', 'Project three'])
    )
    await expect(canvas.getByRole('tabpanel')).toHaveFocus()
    await expect(liveRegion(canvasElement)).toHaveTextContent(
      'Moved Project one to position 2 of 3'
    )
  }
}

// RTC-15 — as in a real drag, moves and the release land on whatever lies under the pointer (the
// row, the destination tab), not on the pressed tab.
export const ReordersByDragOverOtherTargets: Story = {
  args: { onReorder: fn() },
  play: async ({ args, canvas, userEvent }) => {
    const outer = canvas.getByRole('tablist', { name: 'Projects' })
    const one = canvas.getByRole('tab', { name: 'Project one' })
    const three = canvas.getByRole('tab', { name: 'Project three' })
    const r = one.getBoundingClientRect()
    const at = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }
    const t = rectOf(three)
    const drop = { clientX: t.right - 2, clientY: t.top + t.height / 2 }
    await userEvent.pointer([
      { keys: '[MouseLeft>]', target: one, coords: at },
      { target: outer, coords: { ...at, clientX: at.clientX + 10 } },
      { target: three, coords: drop },
      { keys: '[/MouseLeft]', target: three, coords: drop }
    ])
    await expect(args.onReorder).toHaveBeenLastCalledWith('outer', 'p1', 2)
    await expect(orderOf(outer)).toEqual(['Project two', 'Project three', 'Project one'])
    await expect(args.onSelect).not.toHaveBeenCalled()
  }
}

// RTC-16 — a pointer cancel mid-drag ends the drag, reports nothing and leaves the order unchanged.
export const PointerCancelEndsDrag: Story = {
  args: { onReorder: fn() },
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    const outer = canvas.getByRole('tablist', { name: 'Projects' })
    const one = canvas.getByRole('tab', { name: 'Project one' })
    const r = one.getBoundingClientRect()
    const at = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }
    const far = rectOf(canvas.getByRole('tab', { name: 'Project three' })).right + 20
    await userEvent.pointer([
      { keys: '[MouseLeft>]', target: one, coords: at },
      { target: one, coords: { ...at, clientX: at.clientX + 10 } },
      { target: one, coords: { ...at, clientX: far } }
    ])
    await expect(canvasElement.querySelector('[data-dragging="true"]')).not.toBeNull()
    one.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 1 }))
    await waitFor(() => expect(canvasElement.querySelector('[data-dragging="true"]')).toBeNull())
    await expect(canvasElement.querySelector('.tab-control__drop-indicator')).toBeNull()
    await userEvent.pointer({ keys: '[/MouseLeft]', target: one, coords: { ...at, clientX: far } })
    await expect(args.onReorder).not.toHaveBeenCalled()
    await expect(args.onSelect).not.toHaveBeenCalled()
    await expect(orderOf(outer)).toEqual(['Project one', 'Project two', 'Project three'])
  }
}

// RTC-15 — without onReorder a press that travels past the threshold starts no drag and selects.
export const NoDragWithoutCallback: Story = {
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    const two = canvas.getByRole('tab', { name: 'Project two' })
    const r = two.getBoundingClientRect()
    const at = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }
    await userEvent.pointer([
      { keys: '[MouseLeft>]', target: two, coords: at },
      { target: two, coords: { ...at, clientX: at.clientX + 20 } }
    ])
    await expect(canvasElement.querySelector('[data-dragging="true"]')).toBeNull()
    await expect(canvasElement.querySelector('.tab-control__drop-indicator')).toBeNull()
    await userEvent.pointer({
      keys: '[/MouseLeft]',
      target: two,
      coords: { ...at, clientX: at.clientX + 20 }
    })
    await expect(args.onSelect).toHaveBeenCalledWith('outer', 'p2')
  }
}

// RTC-15 — a press released outside the row before the threshold is over: a later move across the
// row with no button held starts no drag.
export const ReleaseOutsideRowEndsPress: Story = {
  args: { onReorder: fn() },
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    const outer = canvas.getByRole('tablist', { name: 'Projects' })
    const one = canvas.getByRole('tab', { name: 'Project one' })
    const panel = canvas.getByRole('tabpanel')
    const r = one.getBoundingClientRect()
    const at = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }
    const p = rectOf(panel)
    await userEvent.pointer([
      { keys: '[MouseLeft>]', target: one, coords: at },
      { keys: '[/MouseLeft]', target: panel, coords: { clientX: p.left + 5, clientY: p.top + 5 } }
    ])
    const far = rectOf(canvas.getByRole('tab', { name: 'Project three' })).right - 2
    await userEvent.pointer([
      { target: one, coords: { ...at, clientX: at.clientX + 10 } },
      { target: outer, coords: { ...at, clientX: far } }
    ])
    await expect(canvasElement.querySelector('[data-dragging="true"]')).toBeNull()
    await expect(canvasElement.querySelector('.tab-control__drop-indicator')).toBeNull()
    await expect(args.onReorder).not.toHaveBeenCalled()
    await expect(orderOf(outer)).toEqual(['Project one', 'Project two', 'Project three'])
  }
}
