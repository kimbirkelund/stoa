import { useEffect, useRef, type JSX } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import type { SectionContext } from '@stoa/plugin-api/renderer'
import { expect, fn } from 'storybook/test'
import { placeholderSectionType } from './placeholderSectionType'

function Section({ remove }: SectionContext): JSX.Element {
  const container = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!container.current) return
    const content = placeholderSectionType.create('section', { remove })
    content.attach(container.current)
    return () => {
      content.detach()
      content.dispose()
    }
  }, [remove])
  return <div ref={container} />
}

const meta = {
  title: 'Plugins/Placeholder',
  component: Section,
  args: { remove: fn() },
  parameters: { a11y: { test: 'error' } }
} satisfies Meta<typeof Section>

export default meta
type Story = StoryObj<typeof meta>

// RWB-10 — a line of text, and a button that asks for the section's removal.
export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await expect(await canvas.findByText('Placeholder content')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Remove section' }))
    await expect(args.remove).toHaveBeenCalledOnce()
  }
}
