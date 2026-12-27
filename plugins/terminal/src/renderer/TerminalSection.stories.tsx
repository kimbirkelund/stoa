import { StrictMode, useState, type JSX } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, spyOn, waitFor, type UserEventObject } from 'storybook/test'
import { fakeTerminalApi, type FakeTerminalApi } from './fakeTerminalApi'
import { TerminalSession } from './session'
import { element, pressKey, screenLines } from './storyHelpers'
import { readTerminalTheme } from './theme'
import { TerminalSection, type TerminalSectionProps } from './TerminalSection'

type Canvas = Parameters<NonNullable<Story['play']>>[0]['canvas']

// Made anew before each story, since a session starts when it is made.
let api: FakeTerminalApi
let session: TerminalSession

const WIDE = 600
const NARROW = 300

/** Shows the section at a width that can be changed, also while it is not shown. */
function Host(props: TerminalSectionProps): JSX.Element {
  const [shown, setShown] = useState(true)
  const [width, setWidth] = useState(WIDE)
  return (
    <>
      <button type="button" onClick={() => setShown(!shown)}>
        {shown ? 'Hide' : 'Show'}
      </button>
      <button type="button" onClick={() => setWidth(width === WIDE ? NARROW : WIDE)}>
        Change width
      </button>
      <div style={{ width, height: 300 }}>{shown && <TerminalSection {...props} />}</div>
    </>
  )
}

const meta = {
  title: 'Controls/TerminalSection',
  component: TerminalSection,
  // The session of the args is a stand-in: `render` passes the one made for the story.
  args: { session: undefined as unknown as TerminalSession, onRemove: fn() },
  argTypes: { session: { control: false, table: { disable: true } } },
  parameters: { a11y: { test: 'error' } },
  // `start` in a story's parameters is what starting the process waits for.
  beforeEach: ({ parameters }) => {
    api = fakeTerminalApi(parameters.start as (() => Promise<void>) | undefined)
    session = new TerminalSession(api, { command: 'pwsh', args: ['-NoLogo'] })
    const made = session
    return () => made.dispose()
  },
  render: ({ onRemove }) => (
    <StrictMode>
      <Host session={session} onRemove={onRemove} />
    </StrictMode>
  )
} satisfies Meta<typeof TerminalSection>

export default meta
type Story = StoryObj<typeof meta>

const expectLine = (root: HTMLElement, row: number, text: string): Promise<void> =>
  waitFor(() => expect(screenLines(root)[row - 1]).toBe(text))

const press = (userEvent: UserEventObject, canvas: Canvas, name: string): Promise<void> =>
  userEvent.click(canvas.getByRole('button', { name }))

const focusTerminal = async (
  userEvent: UserEventObject,
  canvas: Canvas,
  root: HTMLElement
): Promise<void> => {
  await userEvent.click(element(root, '.xterm-screen'))
  await expect(canvas.getByRole('textbox', { name: 'Terminal input' })).toHaveFocus()
}

// RTM-23, RTM-18 — the bar shows the command, the rest of the section shows the output.
export const ShowsOutput: Story = {
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('pwsh -NoLogo')
    api.pushData('first\r\nsecond')
    await expectLine(canvasElement, 1, 'first')
    await expectLine(canvasElement, 2, 'second')
    const view = element(canvasElement, '.terminal-section__view').getBoundingClientRect()
    const bar = element(canvasElement, '.terminal-section__bar').getBoundingClientRect()
    await expect(view.height + bar.height).toBeCloseTo(300)
    await expect(bar.height).toBeLessThan(50)
  }
}

// RTM-18 — a program on the alternate screen puts its text where it wants; the earlier screen is back
// when it leaves, also when the section was not shown in between (RTM-21).
export const AlternateScreen: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    api.pushData('earlier')
    await expectLine(canvasElement, 1, 'earlier')
    api.pushData('\x1b[?1049h\x1b[2J\x1b[3;5Hfull screen')
    await expectLine(canvasElement, 3, '    full screen')
    await expectLine(canvasElement, 1, '')
    await press(userEvent, canvas, 'Hide')
    await expect(canvasElement.querySelector('.xterm')).toBeNull()
    await press(userEvent, canvas, 'Show')
    await expectLine(canvasElement, 3, '    full screen')
    await expectLine(canvasElement, 1, '')
    api.pushData('\x1b[?1049l')
    await expectLine(canvasElement, 1, 'earlier')
    await expectLine(canvasElement, 3, '')
  }
}

// RTM-17 — typing reaches the process, also the chords the tab control and the deck use elsewhere.
export const Types: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await focusTerminal(userEvent, canvas, canvasElement)
    await userEvent.keyboard('ls{Enter}')
    await waitFor(() => expect(api.input()).toBe('ls\r'))
    await userEvent.keyboard('{Shift>}H{/Shift}')
    await waitFor(() => expect(api.input()).toBe('ls\rH'))
    const input = canvas.getByRole('textbox', { name: 'Terminal input' })
    pressKey(input, { key: 'l', code: 'KeyL', keyCode: 76, ctrlKey: true })
    await waitFor(() => expect(api.input()).toBe('ls\rH\x0c'))
    pressKey(input, { key: 'Delete', code: 'Delete', keyCode: 46 })
    await waitFor(() => expect(api.input()).toBe('ls\rH\x0c\x1b[3~'))
    const sent = api.input()
    pressKey(input, { key: 'h', code: 'KeyH', keyCode: 72, ctrlKey: true })
    pressKey(input, { key: 'j', code: 'KeyJ', keyCode: 74, ctrlKey: true })
    pressKey(input, { key: 'k', code: 'KeyK', keyCode: 75, ctrlKey: true })
    pressKey(input, { key: 'Insert', code: 'Insert', keyCode: 45 })
    pressKey(input, { key: 'Escape', code: 'Escape', keyCode: 27, shiftKey: true })
    await waitFor(() => expect(api.input()).toBe(`${sent}\x08\x0a\x0b\x1b[2~\x1b`))
    await expect(input).toHaveFocus()
    await expect(canvasElement.querySelector('[data-normal-mode]')).toBeNull()
  }
}

// RTM-17 — an Escape that the deck takes on the way down, moving focus out (RSD-31), writes nothing,
// although its release still comes. A listener stands in for the deck here.
export const LeavesByEscape: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const outside = canvas.getByRole('button', { name: 'Hide' })
    const leave = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      outside.focus()
    }
    canvasElement.addEventListener('keydown', leave, true)
    try {
      await focusTerminal(userEvent, canvas, canvasElement)
      await userEvent.keyboard('a{Escape}')
      await expect(outside).toHaveFocus()
      await focusTerminal(userEvent, canvas, canvasElement)
      await userEvent.keyboard('b')
      await waitFor(() => expect(api.input()).toBe('ab'))
    } finally {
      canvasElement.removeEventListener('keydown', leave, true)
    }
  }
}

// RTM-19 — a click is written as a report, but only once the program has asked for reports.
export const ReportsMouse: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await focusTerminal(userEvent, canvas, canvasElement)
    await expect(api.input()).toBe('')
    api.pushData('\x1b[?1000h\x1b[?1006h')
    await waitFor(() => expect(element(canvasElement, '.xterm')).toHaveClass('enable-mouse-events'))
    await userEvent.click(element(canvasElement, '.xterm-screen'))
    // Press and release, at a column and row.
    await waitFor(() =>
      // eslint-disable-next-line no-control-regex
      expect(api.input()).toMatch(/^\x1b\[<0;\d+;\d+M\x1b\[<0;\d+;\d+m$/)
    )
  }
}

// A link in the output (OSC 8) opens nothing: its address comes from whatever the process prints.
export const IgnoresLinks: Story = {
  play: async ({ canvasElement }) => {
    const open = spyOn(window, 'open').mockReturnValue(null)
    const confirm = spyOn(window, 'confirm').mockReturnValue(true)
    api.pushData('\x1b]8;;https://example.com\x1b\\a link\x1b]8;;\x1b\\')
    await expectLine(canvasElement, 1, 'a link')
    const screen = element(canvasElement, '.xterm-screen')
    const { left, top } = screen.getBoundingClientRect()
    const at = { clientX: left + 10, clientY: top + 5, bubbles: true, cancelable: true }
    // xterm looks for a link on a move, and marks that it has found one.
    screen.dispatchEvent(new MouseEvent('mousemove', at))
    await waitFor(() => expect(screen).toHaveClass('xterm-cursor-pointer'))
    screen.dispatchEvent(new MouseEvent('mousedown', at))
    screen.dispatchEvent(new MouseEvent('mouseup', at))
    await expect(confirm).not.toHaveBeenCalled()
    await expect(open).not.toHaveBeenCalled()
  }
}

// RTM-20 — the process gets the new size when the section changes width, and when it changed while the
// section was not shown; nothing is sent in between.
export const FollowsSize: Story = {
  play: async ({ canvas, userEvent }) => {
    await waitFor(() => expect(api.resized).toHaveLength(1))
    const wide = api.resized[0].cols
    await press(userEvent, canvas, 'Change width')
    await waitFor(() => expect(api.resized).toHaveLength(2))
    const narrow = api.resized[1].cols
    await expect(narrow).toBeLessThan(wide)
    await press(userEvent, canvas, 'Hide')
    await press(userEvent, canvas, 'Change width')
    await expect(api.resized).toHaveLength(2)
    await press(userEvent, canvas, 'Show')
    await waitFor(() => expect(api.resized).toHaveLength(3))
    await expect(api.resized[2].cols).toBe(wide)
    await expect(api.resized[2].rows).toBe(api.resized[0].rows)
  }
}

let completeStart: () => void
// RTM-20 — a size found before the process has started is given to it once it has.
export const FitsBeforeStart: Story = {
  parameters: { start: () => new Promise<void>((resolve) => (completeStart = resolve)) },
  play: async ({ canvas, canvasElement, userEvent }) => {
    api.pushData('0123456789'.repeat(7) + '\r\n')
    await waitFor(() => expect(screenLines(canvasElement)[0]).toMatch(/^0123456789/))
    await press(userEvent, canvas, 'Change width')
    // The text wraps at the new width, so the screen has been fitted.
    await waitFor(() => expect(screenLines(canvasElement)[1]).not.toBe(''))
    const cols = screenLines(canvasElement)[0].length
    await expect(api.resized).toEqual([])
    completeStart()
    await waitFor(() => expect(api.resized).toHaveLength(1))
    await expect(api.resized[0].cols).toBe(cols)
  }
}

// RTM-21 — the screen is kept while the section is not shown, and takes in what is output meanwhile.
export const KeepsScreen: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    api.pushData('before')
    await expectLine(canvasElement, 1, 'before')
    await press(userEvent, canvas, 'Hide')
    await expect(canvasElement.querySelector('.xterm')).toBeNull()
    api.pushData('\r\nmeanwhile')
    await press(userEvent, canvas, 'Show')
    await expectLine(canvasElement, 1, 'before')
    await expectLine(canvasElement, 2, 'meanwhile')
    await focusTerminal(userEvent, canvas, canvasElement)
    await userEvent.keyboard('x')
    await waitFor(() => expect(api.input()).toBe('x'))
    await expect(api.created).toHaveLength(1)
    await expect(api.killed).toEqual([])
  }
}

// RTM-24 — after exit the bar shows the code, and the last screen stays.
export const Exited: Story = {
  play: async ({ canvas, canvasElement }) => {
    api.pushData('last words')
    api.pushExit(3)
    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent('Exited (code 3)'))
    await expectLine(canvasElement, 1, 'last words')
  }
}

// RTM-25 — the message of a failed start is shown.
export const FailedToStart: Story = {
  parameters: { start: () => Promise.reject(new Error('Command not found: pwsh')) },
  play: async ({ canvas }) => {
    await waitFor(() =>
      expect(canvas.getByRole('status')).toHaveTextContent('Command not found: pwsh')
    )
    await expect(canvas.getByRole('button', { name: 'Remove section' })).toBeVisible()
  }
}

// RWB-10 — the owner removes the section.
export const Removes: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await press(userEvent, canvas, 'Remove section')
    await expect(args.onRemove).toHaveBeenCalledTimes(1)
  }
}

// RTM-26 — the colours are the theme's, and follow a change of theme, also one while not shown.
export const FollowsTheme: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const themed = element(canvasElement, '[data-theme]')
    const original = themed.dataset.theme
    /** A token's colour the way computed styles give it. */
    const token = (name: string): string => {
      const probe = themed.appendChild(document.createElement('i'))
      probe.style.color = `var(--color-terminal-${name})`
      const { color } = getComputedStyle(probe)
      probe.remove()
      return color
    }
    const expectColors = async (): Promise<void> => {
      // Read before waiting: `waitFor` tries again at once when the page changes, as `token` makes it.
      const red = token('red')
      await waitFor(() =>
        expect(getComputedStyle(element(canvasElement, '.xterm-fg-1')).color).toBe(red)
      )
      const rows = getComputedStyle(element(canvasElement, '.xterm-rows'))
      await expect(rows.color).toBe(token('foreground'))
      const scrollable = getComputedStyle(element(canvasElement, '.xterm-scrollable-element'))
      await expect(scrollable.backgroundColor).toBe(token('background'))
    }
    try {
      api.pushData('plain \x1b[31mred\x1b[0m')
      await expectLine(canvasElement, 1, 'plain red')
      themed.dataset.theme = 'light'
      const light = Object.entries(readTerminalTheme(themed))
      await expectColors()
      themed.dataset.theme = 'dark'
      const dark = Object.entries(readTerminalTheme(themed))
      // Each theme gives every colour a value of its own.
      await expect(light.filter(([, color]) => color === '')).toEqual([])
      await expect(dark.filter(([, color], i) => color === light[i][1])).toEqual([])
      await expectColors()
      await press(userEvent, canvas, 'Hide')
      themed.dataset.theme = 'light'
      await press(userEvent, canvas, 'Show')
      await expectColors()
    } finally {
      themed.dataset.theme = original
    }
  }
}
