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

const press = (target: HTMLElement, key: string): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  target.dispatchEvent(event)
  return event
}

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

// RTC-3, RTC-4 — h/l, the arrows, Home and End move focus along a row, stop at the ends and select
// the tab they land on, at both levels; the panel's name follows.
export const SelectsByMovementAlongRow: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const selected = async (el: HTMLElement, value: boolean): Promise<void> =>
      expect(el).toHaveAttribute('aria-selected', String(value))
    const panel = canvas.getByRole('tabpanel')
    const one = canvas.getByRole('tab', { name: 'Project one' })
    const two = canvas.getByRole('tab', { name: 'Project two' })
    const three = canvas.getByRole('tab', { name: 'Project three' })
    one.focus()
    await userEvent.keyboard('l')
    await expect(two).toHaveFocus()
    await expect(args.onSelect).toHaveBeenLastCalledWith('outer', 'p2')
    await selected(two, true)
    await selected(one, false)
    await expect(panel).toHaveAccessibleName('Logs')
    await userEvent.keyboard('{ArrowRight}')
    await expect(three).toHaveFocus()
    await expect(args.onSelect).toHaveBeenLastCalledWith('outer', 'p3')
    await selected(three, true)
    await expect(panel).toHaveAccessibleName('Project three')
    await userEvent.keyboard('l')
    await expect(three).toHaveFocus()
    await expect(args.onSelect).toHaveBeenCalledTimes(2)
    await userEvent.keyboard('h')
    await expect(two).toHaveFocus()
    await expect(args.onSelect).toHaveBeenLastCalledWith('outer', 'p2')
    await userEvent.keyboard('{ArrowLeft}')
    await expect(one).toHaveFocus()
    await expect(args.onSelect).toHaveBeenLastCalledWith('outer', 'p1')
    await userEvent.keyboard('h')
    await expect(one).toHaveFocus()
    await expect(args.onSelect).toHaveBeenCalledTimes(4)
    await userEvent.keyboard('{End}')
    await expect(three).toHaveFocus()
    await expect(args.onSelect).toHaveBeenLastCalledWith('outer', 'p3')
    await selected(three, true)
    await userEvent.keyboard('{Home}')
    await expect(one).toHaveFocus()
    await expect(args.onSelect).toHaveBeenLastCalledWith('outer', 'p1')
    await selected(one, true)
    await selected(three, false)
    await expect(args.onSelect).toHaveBeenCalledTimes(6)
    await expect(panel).toHaveAccessibleName('Shell')

    const shell = canvas.getByRole('tab', { name: 'Shell' })
    const editor = canvas.getByRole('tab', { name: 'Editor' })
    shell.focus()
    await userEvent.keyboard('l')
    await expect(editor).toHaveFocus()
    await expect(args.onSelect).toHaveBeenLastCalledWith('inner', 'p1-b')
    await selected(editor, true)
    await selected(shell, false)
    await expect(panel).toHaveAccessibleName('Editor')
    await userEvent.keyboard('l')
    await expect(editor).toHaveFocus()
    await expect(args.onSelect).toHaveBeenCalledTimes(7)
    await userEvent.keyboard('h')
    await expect(shell).toHaveFocus()
    await expect(args.onSelect).toHaveBeenLastCalledWith('inner', 'p1-a')
    await userEvent.keyboard('{ArrowRight}')
    await expect(editor).toHaveFocus()
    await expect(args.onSelect).toHaveBeenLastCalledWith('inner', 'p1-b')
    await userEvent.keyboard('{ArrowLeft}')
    await expect(shell).toHaveFocus()
    await expect(args.onSelect).toHaveBeenLastCalledWith('inner', 'p1-a')
    await userEvent.keyboard('{End}')
    await expect(editor).toHaveFocus()
    await expect(args.onSelect).toHaveBeenLastCalledWith('inner', 'p1-b')
    await userEvent.keyboard('{Home}')
    await expect(shell).toHaveFocus()
    await expect(args.onSelect).toHaveBeenLastCalledWith('inner', 'p1-a')
    await selected(shell, true)
    await expect(args.onSelect).toHaveBeenCalledTimes(12)
    await expect(panel).toHaveAccessibleName('Shell')
  }
}

// RTC-4 — focus that arrives by other means does not select; Enter and Space then select the
// focused tab.
export const ActivatesByKey: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const two = canvas.getByRole('tab', { name: 'Project two' })
    two.focus()
    await expect(args.onSelect).not.toHaveBeenCalled()
    await expect(two).toHaveAttribute('aria-selected', 'false')
    await userEvent.keyboard('{Enter}')
    await expect(args.onSelect).toHaveBeenCalledWith('outer', 'p2')
    await expect(args.onSelect).toHaveBeenCalledTimes(1)
    const three = canvas.getByRole('tab', { name: 'Project three' })
    three.focus()
    await expect(args.onSelect).toHaveBeenCalledTimes(1)
    await userEvent.keyboard(' ')
    await expect(args.onSelect).toHaveBeenCalledWith('outer', 'p3')
    await expect(args.onSelect).toHaveBeenCalledTimes(2)
  }
}

// RTC-4, RTC-5 — moving between the rows and the panel lands on tabs that are already selected, so
// nothing is reported.
export const MovingBetweenRegionsDoesNotSelect: Story = {
  play: async ({ args, canvas, userEvent }) => {
    canvas.getByRole('tab', { name: 'Project one' }).focus()
    await userEvent.keyboard('j')
    await expect(canvas.getByRole('tab', { name: 'Shell' })).toHaveFocus()
    await userEvent.keyboard('j')
    await expect(canvas.getByRole('tabpanel')).toHaveFocus()
    await userEvent.keyboard('k')
    await expect(canvas.getByRole('tab', { name: 'Shell' })).toHaveFocus()
    await userEvent.keyboard('k')
    await expect(canvas.getByRole('tab', { name: 'Project one' })).toHaveFocus()
    await expect(args.onSelect).not.toHaveBeenCalled()
  }
}

// RTC-4 — entering an inner row that has no selected tab selects its first tab.
export const EnteringRowWithoutSelectionSelects: Story = {
  args: { selectedOuterId: 'p1', selectedInnerId: null },
  play: async ({ args, canvas, userEvent }) => {
    canvas.getByRole('tab', { name: 'Project one' }).focus()
    await userEvent.keyboard('j')
    const shell = canvas.getByRole('tab', { name: 'Shell' })
    await expect(shell).toHaveFocus()
    await expect(args.onSelect).toHaveBeenCalledTimes(1)
    await expect(args.onSelect).toHaveBeenCalledWith('inner', 'p1-a')
    await expect(shell).toHaveAttribute('aria-selected', 'true')
  }
}

// RTC-5 — in the default layout j/k move between the rows and the panel element; keys typed in the
// panel's content are left alone.
export const MovesBetweenRegions: Story = {
  args: { children: <input aria-label="Notes" /> },
  play: async ({ canvas, userEvent }) => {
    canvas.getByRole('tab', { name: 'Project one' }).focus()
    await userEvent.keyboard('j')
    await expect(canvas.getByRole('tab', { name: 'Shell' })).toHaveFocus()
    await userEvent.keyboard('j')
    await expect(canvas.getByRole('tabpanel')).toHaveFocus()
    await userEvent.keyboard('k')
    await expect(canvas.getByRole('tab', { name: 'Shell' })).toHaveFocus()
    await userEvent.keyboard('k')
    await expect(canvas.getByRole('tab', { name: 'Project one' })).toHaveFocus()

    const input = canvas.getByLabelText('Notes')
    await userEvent.click(input)
    await userEvent.keyboard('k')
    await expect(input).toHaveFocus()
    await expect(input).toHaveValue('k')
    await expect(press(input, 'k').defaultPrevented).toBe(false)
  }
}

// RTC-6 — the close button closes the tab, and focus moves to the neighbour.
export const ClosesByButton: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Close Shell' }))
    await expect(args.onClose).toHaveBeenCalledWith('inner', 'p1-a')
    await expect(canvas.queryByRole('tab', { name: 'Shell' })).toBeNull()
    await expect(canvas.getByRole('tab', { name: 'Editor' })).toHaveFocus()
  }
}

// RTC-6 — Delete closes the focused tab and focus lands on its neighbour.
export const ClosesByKey: Story = {
  play: async ({ args, canvas, userEvent }) => {
    canvas.getByRole('tab', { name: 'Shell' }).focus()
    await userEvent.keyboard('{Delete}')
    await expect(args.onClose).toHaveBeenCalledWith('inner', 'p1-a')
    await expect(canvas.getByRole('tab', { name: 'Editor' })).toHaveFocus()
  }
}

// RTC-6 — closing the focused tab by key reports onClose; the control itself selects nothing.
export const ClosesByKeyDoesNotSelect: Story = {
  play: async ({ args, canvas, userEvent }) => {
    canvas.getByRole('tab', { name: 'Shell' }).focus()
    await userEvent.keyboard('{Delete}')
    await expect(args.onClose).toHaveBeenCalledWith('inner', 'p1-a')
    await expect(canvas.getByRole('tab', { name: 'Editor' })).toHaveFocus()
    await expect(args.onSelect).not.toHaveBeenCalled()
  }
}

// RTC-6 — a non-closable tab has no close button and Delete does nothing.
export const NoCloseWhenNotClosable: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.queryByRole('button', { name: 'Close Project three' })).toBeNull()
    canvas.getByRole('tab', { name: 'Project three' }).focus()
    await userEvent.keyboard('{Delete}')
    await expect(args.onClose).not.toHaveBeenCalled()
  }
}

// RTC-7 — the add button and the Insert key add at the focused level; no button without onAdd.
export const AddsByButton: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Add tab to Views' }))
    await expect(args.onAdd).toHaveBeenCalledWith('inner')
    await expect(canvas.getByRole('tab', { name: 'New tab' })).toBeInTheDocument()
  }
}

// RTC-7 — Insert adds at the level of the focused tab.
export const AddsByKey: Story = {
  play: async ({ args, canvas, userEvent }) => {
    canvas.getByRole('tab', { name: 'Project one' }).focus()
    await userEvent.keyboard('{Insert}')
    await expect(args.onAdd).toHaveBeenCalledWith('outer')
    canvas.getByRole('tab', { name: 'Editor' }).focus()
    await userEvent.keyboard('{Insert}')
    await expect(args.onAdd).toHaveBeenLastCalledWith('inner')
  }
}

// RTC-7 — without onAdd there is no add button.
export const NoAddWithoutCallback: Story = {
  args: { onAdd: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: /^Add tab/ })).toBeNull()
  }
}

// RTC-4, RTC-8 — a custom keymap: rebound movement keys move focus and select, replaced defaults
// do not, an empty binding disables, and an unbound key is not prevented.
export const CustomKeymap: Story = {
  args: { keymap: { left: ['a'], right: ['d'], close: [], add: ['Ctrl+n'] } },
  play: async ({ args, canvas, userEvent }) => {
    const two = canvas.getByRole('tab', { name: 'Project two' })
    two.focus()
    await userEvent.keyboard('d')
    await expect(canvas.getByRole('tab', { name: 'Project three' })).toHaveFocus()
    await expect(args.onSelect).toHaveBeenLastCalledWith('outer', 'p3')
    await userEvent.keyboard('a')
    await expect(two).toHaveFocus()
    await expect(args.onSelect).toHaveBeenLastCalledWith('outer', 'p2')
    await userEvent.keyboard('l')
    await expect(two).toHaveFocus()
    await userEvent.keyboard('{ArrowRight}')
    await expect(two).toHaveFocus()
    await expect(args.onSelect).toHaveBeenCalledTimes(2)

    await userEvent.keyboard('{Control>}n{/Control}')
    await expect(args.onAdd).toHaveBeenCalledWith('outer')

    await userEvent.keyboard('{Delete}')
    await expect(args.onClose).not.toHaveBeenCalled()
    await expect(press(two, 'Delete').defaultPrevented).toBe(false)
    await expect(press(two, 'x').defaultPrevented).toBe(false)
    await expect(press(two, 'd').defaultPrevented).toBe(true)
  }
}

// RTC-12 — roles, names and states of the ARIA tabs pattern.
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
    await expect(canvas.getByRole('tab', { name: 'Editor' })).toHaveAttribute('tabindex', '-1')
    await expect(shell).toHaveAttribute('tabindex', '0')
    await userEvent.click(canvas.getByRole('tab', { name: 'Project three' }))
    await expect(canvas.getByRole('tabpanel')).toHaveAccessibleName('Project three')
  }
}

// RTC-8 — with `activate` rebound, Enter and Space no longer select (not even by the native button
// click) and the new chord does.
export const ActivateRebound: Story = {
  args: { keymap: { activate: ['a'] } },
  play: async ({ args, canvas, userEvent }) => {
    canvas.getByRole('tab', { name: 'Project two' }).focus()
    await userEvent.keyboard('{Enter}')
    await userEvent.keyboard(' ')
    await expect(args.onSelect).not.toHaveBeenCalled()
    await userEvent.keyboard('a')
    await expect(args.onSelect).toHaveBeenCalledWith('outer', 'p2')
    await userEvent.click(canvas.getByRole('tab', { name: 'Project three' }))
    await expect(args.onSelect).toHaveBeenLastCalledWith('outer', 'p3')
  }
}

// RTC-5 — a control nested in the panel handles its own keys; the outer one leaves them alone.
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
        onSelect={fn()}
      />
    )
  },
  play: async ({ canvas, userEvent }) => {
    canvas.getByRole('tab', { name: 'Nested A' }).focus()
    await userEvent.keyboard('l')
    await expect(canvas.getByRole('tab', { name: 'Nested B' })).toHaveFocus()
    await userEvent.keyboard('{Home}')
    await expect(canvas.getByRole('tab', { name: 'Nested A' })).toHaveFocus()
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

// RTC-4, RTC-5, RTC-9, RTC-10 — outer row vertical on the left, inner row horizontal on top.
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

    canvas.getByRole('tab', { name: 'Project one' }).focus()
    await userEvent.keyboard('j')
    await expect(canvas.getByRole('tab', { name: 'Project two' })).toHaveFocus()
    await expect(args.onSelect).toHaveBeenLastCalledWith('outer', 'p2')
    await userEvent.keyboard('k')
    await expect(canvas.getByRole('tab', { name: 'Project one' })).toHaveFocus()
    await expect(args.onSelect).toHaveBeenLastCalledWith('outer', 'p1')

    canvas.getByRole('tab', { name: 'Shell' }).focus()
    await userEvent.keyboard('h')
    await expect(canvas.getByRole('tab', { name: 'Project one' })).toHaveFocus()
    await userEvent.keyboard('l')
    await expect(canvas.getByRole('tab', { name: 'Shell' })).toHaveFocus()
    await userEvent.keyboard('j')
    await expect(canvas.getByRole('tabpanel')).toHaveFocus()
  }
}

// RTC-5, RTC-9, RTC-10 — both rows below the panel.
export const LayoutRowsAtBottom: Story = {
  decorators: [
    withCss(
      'layout-bottom',
      `--tab-control-areas: 'panel' 'outer' 'inner'; --tab-control-rows: 1fr auto auto;`
    )
  ],
  play: async ({ canvas, userEvent }) => {
    const outer = canvas.getByRole('tablist', { name: 'Projects' })
    const inner = canvas.getByRole('tablist', { name: 'Views' })
    const panel = canvas.getByRole('tabpanel')
    await expect(rectOf(panel).bottom).toBeLessThanOrEqual(rectOf(outer).top + 1)
    await expect(rectOf(outer).bottom).toBeLessThanOrEqual(rectOf(inner).top + 1)
    await expect(outer).toHaveAttribute('aria-orientation', 'horizontal')
    await expect(inner).toHaveAttribute('aria-orientation', 'horizontal')

    canvas.getByRole('tab', { name: 'Project one' }).focus()
    await userEvent.keyboard('j')
    await expect(canvas.getByRole('tab', { name: 'Shell' })).toHaveFocus()
    await userEvent.keyboard('k')
    await expect(canvas.getByRole('tab', { name: 'Project one' })).toHaveFocus()
    await userEvent.keyboard('k')
    await expect(canvas.getByRole('tabpanel')).toHaveFocus()
  }
}

// RTC-5, RTC-9, RTC-10 — both rows vertical, side by side, left of the panel.
export const LayoutBothVertical: Story = {
  decorators: [
    withCss(
      'layout-both-vertical',
      `--tab-control-areas: 'outer inner panel'; --tab-control-columns: auto auto 1fr;
       --tab-control-rows: 1fr; --tab-control-outer-orientation: vertical;
       --tab-control-inner-orientation: vertical;`
    )
  ],
  play: async ({ canvas, userEvent }) => {
    const outer = canvas.getByRole('tablist', { name: 'Projects' })
    const inner = canvas.getByRole('tablist', { name: 'Views' })
    const panel = canvas.getByRole('tabpanel')
    await expect(rectOf(outer).right).toBeLessThanOrEqual(rectOf(inner).left + 1)
    await expect(rectOf(inner).right).toBeLessThanOrEqual(rectOf(panel).left + 1)
    await expect(outer).toHaveAttribute('aria-orientation', 'vertical')
    await expect(inner).toHaveAttribute('aria-orientation', 'vertical')

    canvas.getByRole('tab', { name: 'Shell' }).focus()
    await userEvent.keyboard('j')
    await expect(canvas.getByRole('tab', { name: 'Editor' })).toHaveFocus()
    await userEvent.keyboard('k')
    await expect(canvas.getByRole('tab', { name: 'Shell' })).toHaveFocus()
    await userEvent.keyboard('l')
    await expect(canvas.getByRole('tabpanel')).toHaveFocus()
    await userEvent.keyboard('h')
    await expect(canvas.getByRole('tab', { name: 'Shell' })).toHaveFocus()
    await userEvent.keyboard('h')
    await expect(canvas.getByRole('tab', { name: 'Project one' })).toHaveFocus()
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

// RTC-1, RTC-5 — an outer tab with no inner tabs labels the panel and the empty row is skipped.
export const OuterTabWithoutInnerTabs: Story = {
  args: { selectedOuterId: 'p3', selectedInnerId: null },
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole('tabpanel')).toHaveAccessibleName('Project three')
    await expect(
      canvas.getByRole('tablist', { name: 'Views' }).querySelectorAll('[role=tab]')
    ).toHaveLength(0)
    canvas.getByRole('tab', { name: 'Project three' }).focus()
    await userEvent.keyboard('j')
    await expect(canvas.getByRole('tabpanel')).toHaveFocus()
  }
}

// Overflow rule (description.md, "Overflow scrolls") — a row that does not fit scrolls, and focusing
// the last tab scrolls it into view.
export const OverflowingRow: Story = {
  args: {
    tabs: Array.from({ length: 30 }, (_, i) => ({
      id: `t${i}`,
      label: `Tab number ${i}`,
      tabs: []
    })),
    selectedOuterId: 't0',
    selectedInnerId: null
  },
  decorators: [withCss('overflow-row', '', '320px')],
  play: async ({ canvas, userEvent }) => {
    const list = canvas.getByRole('tablist', { name: 'Projects' })
    await expect(list.scrollWidth).toBeGreaterThan(list.clientWidth)
    canvas.getByRole('tab', { name: 'Tab number 0' }).focus()
    await userEvent.keyboard('{End}')
    const last = canvas.getByRole('tab', { name: 'Tab number 29' })
    await expect(last).toHaveFocus()
    await expect(rectOf(last).right).toBeLessThanOrEqual(rectOf(list).right + 1)
    await expect(list.scrollLeft).toBeGreaterThan(0)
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

// RTC-14, RTC-17 — the default move keys reorder within a horizontal row at both levels, stop at
// the ends, ignore the cross axis and keep focus on the moved tab.
export const ReordersByKey: Story = {
  args: { onReorder: fn() },
  play: async ({ args, canvas, userEvent }) => {
    const outer = canvas.getByRole('tablist', { name: 'Projects' })
    const one = canvas.getByRole('tab', { name: 'Project one' })
    one.focus()
    await userEvent.keyboard('{Shift>}L{/Shift}')
    await expect(args.onReorder).toHaveBeenLastCalledWith('outer', 'p1', 1)
    await expect(orderOf(outer)).toEqual(['Project two', 'Project one', 'Project three'])
    await expect(canvas.getByRole('tab', { name: 'Project one' })).toHaveFocus()
    await userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}')
    await expect(orderOf(outer)).toEqual(['Project two', 'Project three', 'Project one'])
    await expect(canvas.getByRole('tab', { name: 'Project one' })).toHaveFocus()
    await userEvent.keyboard('{Shift>}L{/Shift}')
    await userEvent.keyboard('{Shift>}J{/Shift}')
    await userEvent.keyboard('{Shift>}{ArrowUp}{/Shift}')
    await expect(args.onReorder).toHaveBeenCalledTimes(2)
    await expect(orderOf(outer)).toEqual(['Project two', 'Project three', 'Project one'])
    await expect(canvas.getByRole('tab', { name: 'Project one' })).toHaveFocus()

    const inner = canvas.getByRole('tablist', { name: 'Views' })
    canvas.getByRole('tab', { name: 'Shell' }).focus()
    await userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}')
    await expect(args.onReorder).toHaveBeenLastCalledWith('inner', 'p1-a', 1)
    await expect(orderOf(inner)).toEqual(['Editor', 'Shell'])
    await expect(canvas.getByRole('tab', { name: 'Shell' })).toHaveFocus()
    await userEvent.keyboard('{Shift>}H{/Shift}')
    await expect(args.onReorder).toHaveBeenLastCalledWith('inner', 'p1-a', 0)
    await expect(orderOf(inner)).toEqual(['Shell', 'Editor'])
    await userEvent.keyboard('{Shift>}H{/Shift}')
    await expect(args.onReorder).toHaveBeenCalledTimes(4)
    await expect(canvas.getByRole('tab', { name: 'Shell' })).toHaveFocus()
  }
}

// RTC-14, RTC-17 — in rows made vertical by CSS alone, up and down reorder and left and right do
// nothing.
export const ReordersByKeyVertical: Story = {
  args: { onReorder: fn() },
  decorators: [
    withCss(
      'reorder-vertical',
      `--tab-control-areas: 'outer inner panel'; --tab-control-columns: auto auto 1fr;
       --tab-control-rows: 1fr; --tab-control-outer-orientation: vertical;
       --tab-control-inner-orientation: vertical;`
    )
  ],
  play: async ({ args, canvas, userEvent }) => {
    const outer = canvas.getByRole('tablist', { name: 'Projects' })
    canvas.getByRole('tab', { name: 'Project three' }).focus()
    await userEvent.keyboard('{Shift>}K{/Shift}')
    await expect(args.onReorder).toHaveBeenLastCalledWith('outer', 'p3', 1)
    await expect(orderOf(outer)).toEqual(['Project one', 'Project three', 'Project two'])
    await expect(canvas.getByRole('tab', { name: 'Project three' })).toHaveFocus()
    await userEvent.keyboard('{Shift>}{ArrowUp}{/Shift}')
    await expect(orderOf(outer)).toEqual(['Project three', 'Project one', 'Project two'])
    await userEvent.keyboard('{Shift>}K{/Shift}')
    await userEvent.keyboard('{Shift>}L{/Shift}')
    await userEvent.keyboard('{Shift>}{ArrowLeft}{/Shift}')
    await expect(args.onReorder).toHaveBeenCalledTimes(2)
    await expect(canvas.getByRole('tab', { name: 'Project three' })).toHaveFocus()

    const inner = canvas.getByRole('tablist', { name: 'Views' })
    canvas.getByRole('tab', { name: 'Shell' }).focus()
    await userEvent.keyboard('{Shift>}J{/Shift}')
    await expect(args.onReorder).toHaveBeenLastCalledWith('inner', 'p1-a', 1)
    await expect(orderOf(inner)).toEqual(['Editor', 'Shell'])
    await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}')
    await expect(args.onReorder).toHaveBeenCalledTimes(3)
    await expect(canvas.getByRole('tab', { name: 'Shell' })).toHaveFocus()
  }
}

// RTC-14 — remapped move chords work, replaced defaults do not, and an empty binding disables.
export const ReorderKeymapRemapped: Story = {
  args: { onReorder: fn(), keymap: { moveRight: ['Ctrl+ArrowRight'], moveLeft: [] } },
  play: async ({ args, canvas, userEvent }) => {
    const outer = canvas.getByRole('tablist', { name: 'Projects' })
    canvas.getByRole('tab', { name: 'Project one' }).focus()
    await userEvent.keyboard('{Shift>}L{/Shift}')
    await expect(args.onReorder).not.toHaveBeenCalled()
    await userEvent.keyboard('{Control>}{ArrowRight}{/Control}')
    await expect(args.onReorder).toHaveBeenLastCalledWith('outer', 'p1', 1)
    await expect(orderOf(outer)).toEqual(['Project two', 'Project one', 'Project three'])
    await expect(canvas.getByRole('tab', { name: 'Project one' })).toHaveFocus()
    await userEvent.keyboard('{Shift>}H{/Shift}')
    await expect(args.onReorder).toHaveBeenCalledTimes(1)
  }
}

// RTC-14 — without onReorder a move chord neither reorders nor is prevented.
export const NoReorderWithoutCallback: Story = {
  play: async ({ canvas, userEvent }) => {
    const outer = canvas.getByRole('tablist', { name: 'Projects' })
    const one = canvas.getByRole('tab', { name: 'Project one' })
    one.focus()
    await userEvent.keyboard('{Shift>}L{/Shift}')
    await expect(orderOf(outer)).toEqual(['Project one', 'Project two', 'Project three'])
    await expect(one).toHaveFocus()
    const event = new KeyboardEvent('keydown', {
      key: 'L',
      shiftKey: true,
      bubbles: true,
      cancelable: true
    })
    one.dispatchEvent(event)
    await expect(event.defaultPrevented).toBe(false)
  }
}

// RTC-15 — dragging a tab in a horizontal row drops it into the gap under the pointer, forwards
// and backwards, without selecting it.
export const ReordersByDrag: Story = {
  args: { onReorder: fn() },
  play: async ({ args, canvas, userEvent }) => {
    const outer = canvas.getByRole('tablist', { name: 'Projects' })
    const tab = (name: string): HTMLElement => canvas.getByRole('tab', { name })
    const item = (name: string): DOMRect => rectOf(tab(name).parentElement as HTMLElement)
    await dragTab(userEvent, tab('Project one'), item('Project three').left + 1)
    await expect(args.onReorder).toHaveBeenLastCalledWith('outer', 'p1', 1)
    await expect(orderOf(outer)).toEqual(['Project two', 'Project one', 'Project three'])
    await expect(tab('Project one')).toHaveFocus()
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
    canvas.getByRole('tab', { name: 'Project one' }).focus()
    await userEvent.keyboard('{Shift>}L{/Shift}')
    await expect(liveRegion(canvasElement)).toHaveTextContent(
      'Moved Project one to position 2 of 3'
    )
  }
}

// RTC-18 — announceMove supplies the wording.
export const AnnouncesMoveCustom: Story = {
  args: {
    onReorder: fn(),
    announceMove: (label: string, position: number, total: number) =>
      `${label} is now ${position}/${total}`
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    canvas.getByRole('tab', { name: 'Editor' }).focus()
    await userEvent.keyboard('{Shift>}H{/Shift}')
    await expect(liveRegion(canvasElement)).toHaveTextContent('Editor is now 1/2')
  }
}

// RTC-18 — moving back and forth announces each move again, even when the text repeats.
export const AnnouncesRepeatedMove: Story = {
  args: { onReorder: fn() },
  play: async ({ canvas, canvasElement, userEvent }) => {
    canvas.getByRole('tab', { name: 'Project two' }).focus()
    await userEvent.keyboard('{Shift>}L{/Shift}')
    const first = liveRegion(canvasElement).firstElementChild
    await expect(liveRegion(canvasElement)).toHaveTextContent(
      'Moved Project two to position 3 of 3'
    )
    await userEvent.keyboard('{Shift>}H{/Shift}')
    await userEvent.keyboard('{Shift>}L{/Shift}')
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
    canvas.getByRole('tab', { name: 'Project one' }).focus()
    await userEvent.keyboard('{Shift>}L{/Shift}')
    await expect(args.onReorder).toHaveBeenCalledWith('outer', 'p1', 1)
    await expect(liveRegion(canvasElement)).toHaveTextContent('')
  }
}

// RTC-17, RTC-18 — a parent that applies the move later (a store, IPC) after an unrelated render
// still gets focus on the moved tab and the announcement.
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
    canvas.getByRole('tab', { name: 'Project one' }).focus()
    await userEvent.keyboard('{Shift>}L{/Shift}')
    await expect(args.onReorder).toHaveBeenCalledWith('outer', 'p1', 1)
    await expect(liveRegion(canvasElement)).toHaveTextContent('')
    await waitFor(() =>
      expect(orderOf(outer)).toEqual(['Project two', 'Project one', 'Project three'])
    )
    await expect(canvas.getByRole('tab', { name: 'Project one' })).toHaveFocus()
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
