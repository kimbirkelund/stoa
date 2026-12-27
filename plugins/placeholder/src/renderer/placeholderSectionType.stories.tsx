import type { Meta, StoryObj } from '@storybook/react-vite'
import type { SectionActions } from '@stoa/plugin-api/renderer'
import { expect, fn } from 'storybook/test'
import { placeholderSectionType } from './placeholderSectionType'

const content = placeholderSectionType.create('section')

const meta = {
  title: 'Plugins/Placeholder',
  args: { onRemove: fn() },
  parameters: { a11y: { test: 'error' } },
  render: (actions) => <>{content.render(actions)}</>
} satisfies Meta<SectionActions>

export default meta
type Story = StoryObj<typeof meta>

// RWB-10 — a line of text, and a button that asks for the section's removal.
export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByText('Placeholder content')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Remove section' }))
    await expect(args.onRemove).toHaveBeenCalledOnce()
  }
}
