import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { TabControl } from './TabControl'

const tabs = [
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
