import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor } from 'storybook/test'
import type { SectionContent, SectionType } from '@stoa/plugin-api/renderer'
import { fakeTerminalApi, type FakeTerminalApi } from '../terminal/fakeTerminalApi'
import { element, screenLines } from '../terminal/storyHelpers'
import { terminalSectionType } from './terminalSectionType'

// Made anew before each story.
let api: FakeTerminalApi
let type: SectionType
/** What is still to be disposed when the story ends. */
let living: SectionContent[]

const meta = {
  title: 'Controls/TerminalSectionType',
  parameters: { a11y: { test: 'error' } },
  beforeEach: () => {
    api = fakeTerminalApi()
    type = terminalSectionType(api)
    living = []
    return () => living.forEach((content) => content.dispose())
  },
  // What a host gives the content of two sections.
  render: () => (
    <>
      <div id="first" style={{ width: 600, height: 200 }} />
      <div id="second" style={{ width: 600, height: 200 }} />
    </>
  )
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

/** Creates the content of a section and shows it in `container`. */
const show = (container: HTMLElement, remove = fn()): SectionContent => {
  const content = type.create(container.id, { remove })
  living.push(content)
  content.attach(container)
  return content
}

// RTM-16 — creating the content starts one shell, and none runs before. It fills its container, and
// its button asks the host to remove the section.
export const StartsOneShell: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(type).toMatchObject({ id: 'terminal', defaultWidth: 640, minWidth: 240 })
    await expect(api.created).toEqual([])
    const remove = fn()
    show(element(canvasElement, '#first'), remove)
    await waitFor(() => expect(element(canvasElement, '.xterm-screen')).toBeVisible())
    await expect(api.created).toHaveLength(1)
    await expect(api.created[0]).toMatchObject({ command: 'pwsh', args: ['-NoLogo'] })
    const { height } = element(canvasElement, '.terminal-section').getBoundingClientRect()
    await expect(height).toBeCloseTo(200)
    await userEvent.click(canvas.getByRole('button', { name: 'Remove section' }))
    await expect(remove).toHaveBeenCalledTimes(1)
  }
}

// RTM-22 — disposing the content ends its shell and no other.
export const EndsItsShell: Story = {
  play: async ({ canvasElement }) => {
    const first = show(element(canvasElement, '#first'))
    const second = element(canvasElement, '#second')
    show(second)
    await waitFor(() => expect(canvasElement.querySelectorAll('.xterm-screen')).toHaveLength(2))
    const [ended, other] = api.created.map(({ id }) => id)
    first.detach()
    living.shift()
    first.dispose()
    await waitFor(() => expect(api.killed).toEqual([ended]))
    api.pushData('still here', other)
    await waitFor(() => expect(screenLines(second)[0]).toBe('still here'))
    await expect(api.killed).toEqual([ended])
  }
}
