import type { Decorator, Meta, StoryObj } from '@storybook/react-vite'
import { useState, type JSX } from 'react'
import { expect, fn, waitFor } from 'storybook/test'
import { SectionDeck, type DeckSection, type SectionDeckProps } from './SectionDeck'
import { TabControl } from './TabControl'

const text = (words: string): JSX.Element => <p style={{ margin: 8 }}>{words}</p>

// Four 300px sections; the decorators below set the deck's width, so the layout is exact.
const sections: DeckSection[] = [
  {
    id: 'a',
    title: 'Alpha',
    icon: '▣',
    color: 'rgb(45, 108, 223)',
    onColor: 'rgb(255, 255, 255)',
    width: 300,
    minWidth: 200,
    maxWidth: 400,
    content: text('Alpha content')
  },
  {
    id: 'b',
    title: 'Beta',
    icon: '◉',
    color: 'rgb(142, 68, 173)',
    onColor: 'rgb(255, 255, 255)',
    width: 300,
    content: text('Beta content')
  },
  {
    id: 'c',
    title: 'Gamma',
    icon: '▲',
    color: 'rgb(30, 126, 52)',
    onColor: 'rgb(255, 255, 255)',
    width: 300,
    content: <button type="button">Gamma action</button>
  },
  { id: 'd', title: 'Delta', width: 300, content: text('Delta content') }
]

// Holds widths and pinned state like the app would, and still forwards to the spies in args.
function Stateful(props: SectionDeckProps): JSX.Element {
  const [sections, setSections] = useState(props.sections)
  const patch = (id: string, change: Partial<DeckSection>): void =>
    setSections((all) => all.map((s) => (s.id === id ? { ...s, ...change } : s)))
  return (
    <SectionDeck
      {...props}
      sections={sections}
      onPinChange={
        props.onPinChange &&
        ((id, pinned) => {
          props.onPinChange?.(id, pinned)
          patch(id, { pinned })
        })
      }
      onResize={
        props.onResize &&
        ((id, width) => {
          props.onResize?.(id, width)
          patch(id, { width })
        })
      }
    />
  )
}

// A deck of an exact width, so positions can be asserted in px.
function sized(width: number): Decorator {
  return function SizedDecorator(Story) {
    return (
      <div style={{ width, height: 320 }}>
        <Story />
      </div>
    )
  }
}

const meta = {
  title: 'Controls/SectionDeck',
  component: SectionDeck,
  args: { sections, label: 'Sections', onPinChange: fn(), onResize: fn() },
  render: (args) => <Stateful {...args} />,
  decorators: [sized(700)],
  parameters: { layout: 'padded', a11y: { test: 'error' } }
} satisfies Meta<typeof SectionDeck>

export default meta
type Story = StoryObj<typeof meta>

// The scroll commands have no default keys (RSD-15); the scroll stories bind them to these, taking h
// and l from the focus commands.
const scrollKeymap: SectionDeckProps['keymap'] = {
  focusPrevious: [],
  focusNext: [],
  scrollLeft: ['h', 'ArrowLeft'],
  scrollRight: ['l', 'ArrowRight']
}

const deckOf = (root: HTMLElement): HTMLElement =>
  root.querySelector('[data-testid="section-deck"]') as HTMLElement

const sectionOf = (root: HTMLElement, id: string): HTMLElement =>
  root.querySelector(`.section-deck__section[data-id="${id}"]`) as HTMLElement

// Left edges of the sections relative to the deck's left edge, in order.
const leftsOf = (root: HTMLElement): number[] => {
  const origin = deckOf(root).getBoundingClientRect().left
  return [...root.querySelectorAll('.section-deck__section')].map((el) =>
    Math.round(el.getBoundingClientRect().left - origin)
  )
}

// Focuses a section's element without the browser scrolling the deck to it.
const focusSection = (root: HTMLElement, id: string): void =>
  sectionOf(root, id).focus({ preventScroll: true })

const spineOf = (root: HTMLElement, id: string): HTMLElement =>
  sectionOf(root, id).querySelector('.section-deck__spine') as HTMLElement

// Scrolls the deck and waits until the offset is applied; the scroll event is dispatched first, so
// the deck has placed its sections by the time the next line runs.
async function scrollDeck(root: HTMLElement, to: number): Promise<void> {
  const deck = deckOf(root)
  deck.scrollLeft = to
  deck.dispatchEvent(new Event('scroll'))
  await waitFor(() => expect(deck.scrollLeft).toBe(to))
}

// RSD-1, RSD-12 — at the start the sections lie side by side, no spine shows, and the deck and its
// sections are named.
export const Default: Story = {
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole('group', { name: 'Sections' })).toBeInTheDocument()
    await expect(canvas.getByRole('region', { name: 'Alpha' })).toBeInTheDocument()
    await expect(canvas.getAllByRole('region')).toHaveLength(4)
    await expect(leftsOf(canvasElement)).toEqual([0, 300, 600, 900])
    await expect(canvas.queryByRole('button', { name: /^Show / })).toBeNull()
    const deck = deckOf(canvasElement)
    await expect(deck.scrollWidth).toBe(1200)
  }
}

// RSD-2, RSD-3, RSD-10 — scrolled, earlier sections stay at the stack and later ones cover them; a
// section covered down to its spine is collapsed, shows the spine and has inert content.
export const OverlapsWhenScrolled: Story = {
  play: async ({ canvas, canvasElement }) => {
    await scrollDeck(canvasElement, 400)
    await expect(leftsOf(canvasElement)).toEqual([0, 40, 200, 500])
    const alpha = sectionOf(canvasElement, 'a')
    await expect(alpha).toHaveAttribute('data-collapsed', 'true')
    await expect(alpha.querySelector('.section-deck__body')).toHaveAttribute('inert')
    const spine = canvas.getByRole('button', { name: 'Show Alpha' })
    await expect(getComputedStyle(spine).opacity).toBe('1')
    await expect(spine).toHaveTextContent('Alpha')
    await expect(sectionOf(canvasElement, 'b')).not.toHaveAttribute('data-collapsed')
    await expect(
      sectionOf(canvasElement, 'b').querySelector('.section-deck__body')
    ).not.toHaveAttribute('inert')
    // Later sections paint above earlier ones: the point just inside Gamma belongs to Gamma.
    const gamma = sectionOf(canvasElement, 'c').getBoundingClientRect()
    const hit = document.elementFromPoint(gamma.left + 20, gamma.top + 100)
    await expect(sectionOf(canvasElement, 'c').contains(hit)).toBe(true)
  }
}

// RSD-3 — the spine fades in as the section's visible width nears the spine width.
export const SpineFadesIn: Story = {
  play: async ({ canvasElement }) => {
    const spine = spineOf(canvasElement, 'a')
    await scrollDeck(canvasElement, 180)
    await expect(spine).toHaveAttribute('data-shown', 'false')
    await expect(getComputedStyle(spine).visibility).toBe('hidden')
    await scrollDeck(canvasElement, 220)
    await expect(spine).toHaveAttribute('data-shown', 'true')
    await expect(Number(getComputedStyle(spine).opacity)).toBeCloseTo(0.5)
    await scrollDeck(canvasElement, 260)
    await expect(getComputedStyle(spine).opacity).toBe('1')
    await scrollDeck(canvasElement, 0)
    await expect(spine).toHaveAttribute('data-shown', 'false')
  }
}

// RSD-4, RSD-5 — in a deck too narrow for the stack and the last section, that section still comes
// to rest fully visible and pushes the stack out over the left edge.
export const StackScrollsOut: Story = {
  decorators: [sized(400)],
  play: async ({ canvasElement }) => {
    await scrollDeck(canvasElement, 500)
    await expect(leftsOf(canvasElement)).toEqual([0, 40, 100, 400])
    await scrollDeck(canvasElement, 530)
    await expect(leftsOf(canvasElement)).toEqual([-10, 30, 70, 370])
    await scrollDeck(canvasElement, 800)
    await expect(leftsOf(canvasElement)).toEqual([-30, 10, 50, 100])
    const deck = deckOf(canvasElement).getBoundingClientRect()
    const delta = sectionOf(canvasElement, 'd').getBoundingClientRect()
    await expect(Math.round(delta.right)).toBeLessThanOrEqual(Math.round(deck.right))
    // Back to the start, so the accessibility check does not judge a half-faded spine.
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-6 — a pinned section is not covered: the next one stops at its right edge, and it has no
// spine.
export const PinnedSection: Story = {
  decorators: [sized(1000)],
  args: { sections: sections.map((s) => (s.id === 'a' ? { ...s, pinned: true } : s)) },
  play: async ({ canvas, canvasElement }) => {
    await scrollDeck(canvasElement, 200)
    await expect(leftsOf(canvasElement)).toEqual([0, 300, 400, 700])
    await expect(spineOf(canvasElement, 'a')).toBeNull()
    await expect(sectionOf(canvasElement, 'a')).toHaveAttribute('data-pinned', 'true')
    await expect(sectionOf(canvasElement, 'a')).not.toHaveAttribute('data-collapsed')
    await expect(canvas.getByRole('button', { name: 'Pin Alpha' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    // Back to the start, so the accessibility check does not judge a half-faded spine.
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-5, RSD-6 — a collapsed spine slides under the pinned section before it instead of pushing
// it, and the pinned section paints above it.
export const PinnedWallHidesSpine: Story = {
  args: { sections: sections.map((s) => (s.id === 'a' ? { ...s, pinned: true } : s)) },
  play: async ({ canvasElement }) => {
    await scrollDeck(canvasElement, 500)
    await expect(leftsOf(canvasElement)).toEqual([0, 260, 300, 400])
    const deck = deckOf(canvasElement).getBoundingClientRect()
    const pinned = sectionOf(canvasElement, 'a').getBoundingClientRect()
    await expect(Math.round(pinned.right - deck.left)).toBe(300)
    const hit = document.elementFromPoint(deck.left + 280, deck.top + deck.height / 2)
    await expect(sectionOf(canvasElement, 'a').contains(hit)).toBe(true)
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-6 — a pinned section moves out left when a later section must fit in a narrow deck.
export const PinnedGivesWay: Story = {
  decorators: [sized(500)],
  args: {
    sections: sections.slice(0, 3).map((s) => (s.id === 'a' ? { ...s, pinned: true } : s))
  },
  play: async ({ canvasElement }) => {
    await scrollDeck(canvasElement, 200)
    await expect(leftsOf(canvasElement)).toEqual([-100, 200, 400])
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-7 — the pin toggle reports the opposite state and reflects the parent's answer.
export const TogglesPin: Story = {
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    const pin = canvas.getByRole('button', { name: 'Pin Beta' })
    await expect(pin).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(pin)
    await expect(args.onPinChange).toHaveBeenLastCalledWith('b', true)
    await expect(pin).toHaveAttribute('aria-pressed', 'true')
    await scrollDeck(canvasElement, 500)
    // Pinned Beta is a wall: Gamma rests against its right edge at 340, and Alpha's spine stays
    // beside Beta instead of being pushed out.
    await expect(leftsOf(canvasElement)).toEqual([0, 40, 340, 400])
    await scrollDeck(canvasElement, 0)
    await userEvent.click(canvas.getByRole('button', { name: 'Pin Beta' }))
    await expect(args.onPinChange).toHaveBeenLastCalledWith('b', false)
  }
}

// RSD-7 — without onPinChange there is no pin toggle.
export const NoPinWithoutCallback: Story = {
  args: { onPinChange: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: /^Pin / })).toBeNull()
  }
}

// RSD-8, RSD-12 — the resize handle's keys report clamped widths and the handle carries them.
export const ResizesByKey: Story = {
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    const handle = canvas.getByRole('separator', { name: 'Resize Alpha' })
    await expect(handle).toHaveAttribute('aria-valuenow', '300')
    await expect(handle).toHaveAttribute('aria-valuemin', '200')
    await expect(handle).toHaveAttribute('aria-valuemax', '400')
    handle.focus()
    await userEvent.keyboard('{ArrowRight}')
    await expect(args.onResize).toHaveBeenLastCalledWith('a', 316)
    await expect(handle).toHaveAttribute('aria-valuenow', '316')
    await expect(leftsOf(canvasElement)).toEqual([0, 316, 616, 916])
    await userEvent.keyboard('{ArrowLeft}')
    await expect(args.onResize).toHaveBeenLastCalledWith('a', 300)
    await userEvent.keyboard('{End}')
    await expect(args.onResize).toHaveBeenLastCalledWith('a', 400)
    // At the bound the handle still consumes the key: the deck must not scroll instead.
    const deck = deckOf(canvasElement)
    await scrollDeck(canvasElement, 100)
    handle.focus()
    let prevented = false
    // React handles keys at the root and the handle stops them there, so listen on that root.
    canvasElement.addEventListener('keydown', (e) => (prevented = e.defaultPrevented), {
      once: true
    })
    await userEvent.keyboard('{ArrowRight}')
    await expect(prevented).toBe(true)
    await expect(deck.scrollLeft).toBe(100)
    await expect(args.onResize).toHaveBeenCalledTimes(3)
    await userEvent.keyboard('{End}')
    await expect(args.onResize).toHaveBeenCalledTimes(3)
    await userEvent.keyboard('{Home}')
    await expect(args.onResize).toHaveBeenLastCalledWith('a', 200)
    await expect(args.onResize).toHaveBeenCalledTimes(4)
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-8 — dragging the handle reports the width under the pointer, clamped to the bounds.
export const ResizesByDrag: Story = {
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    const handle = canvas.getByRole('separator', { name: 'Resize Alpha' })
    const r = handle.getBoundingClientRect()
    const at = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }
    await userEvent.pointer([
      { keys: '[MouseLeft>]', target: handle, coords: at },
      { target: handle, coords: { ...at, clientX: at.clientX + 50 } }
    ])
    await expect(args.onResize).toHaveBeenLastCalledWith('a', 350)
    await expect(leftsOf(canvasElement)).toEqual([0, 350, 650, 950])
    await userEvent.pointer([
      { target: handle, coords: { ...at, clientX: at.clientX + 500 } },
      { keys: '[/MouseLeft]', target: handle, coords: { ...at, clientX: at.clientX + 500 } }
    ])
    await expect(args.onResize).toHaveBeenLastCalledWith('a', 400)
    const calls = (args.onResize as ReturnType<typeof fn>).mock.calls.length
    await userEvent.pointer({ target: handle, coords: { ...at, clientX: at.clientX - 200 } })
    await expect(args.onResize).toHaveBeenCalledTimes(calls)
  }
}

// RSD-8 — without onResize there is no resize handle.
export const NoResizeWithoutCallback: Story = {
  args: { onResize: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('separator')).toBeNull()
  }
}

// RSD-9 — activating a spine, by pointer or by key, scrolls its section back to rest fully visible.
export const RevealsFromSpine: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const deck = deckOf(canvasElement)
    // Beta rests at 40, so revealing it from scroll 500 lands at 300 - 40 = 260.
    await scrollDeck(canvasElement, 500)
    await userEvent.click(canvas.getByRole('button', { name: 'Show Beta' }))
    await waitFor(() => expect(deck.scrollLeft).toBe(260))
    await expect(leftsOf(canvasElement)).toEqual([0, 40, 340, 640])
    await expect(sectionOf(canvasElement, 'b')).toHaveFocus()

    await scrollDeck(canvasElement, 500)
    canvas.getByRole('button', { name: 'Show Beta' }).focus()
    await userEvent.keyboard('{Enter}')
    await waitFor(() => expect(deck.scrollLeft).toBe(260))
    await expect(leftsOf(canvasElement)).toEqual([0, 40, 340, 640])
    await expect(sectionOf(canvasElement, 'b')).toHaveFocus()
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-10 — a collapsed section's content is out of the focus order; an uncovered one's is not.
export const CollapsedContentIsInert: Story = {
  args: {
    sections: sections.map((s) =>
      s.id === 'a' ? { ...s, content: <button type="button">Alpha action</button> } : s
    )
  },
  play: async ({ canvas, canvasElement }) => {
    const action = canvas.getByText('Alpha action')
    action.focus()
    await expect(action).toHaveFocus()
    action.blur()
    await scrollDeck(canvasElement, 400)
    action.focus()
    await expect(action).not.toHaveFocus()
    const handle = sectionOf(canvasElement, 'a').querySelector('.section-deck__resize')
    await expect(handle).toHaveAttribute('inert')
  }
}

// RSD-11 — a section's colours reach its spine; a section without them takes the theme tokens
// (light --color-accent #2d6cdf, --color-accent-text #ffffff).
export const SectionColours: Story = {
  play: async ({ canvasElement }) => {
    const beta = getComputedStyle(spineOf(canvasElement, 'b'))
    await expect(beta.backgroundColor).toBe('rgb(142, 68, 173)')
    await expect(beta.color).toBe('rgb(255, 255, 255)')
    const delta = getComputedStyle(spineOf(canvasElement, 'd'))
    await expect(delta.backgroundColor).toBe('rgb(45, 108, 223)')
    await expect(delta.color).toBe('rgb(255, 255, 255)')
  }
}

// RSD-11 — in the dark theme the tokens change (--color-bg #16191d, --color-accent #5b8def).
export const DarkTheme: Story = {
  globals: { theme: 'dark' },
  play: async ({ canvasElement }) => {
    await expect(getComputedStyle(sectionOf(canvasElement, 'a')).backgroundColor).toBe(
      'rgb(22, 25, 29)'
    )
    await expect(getComputedStyle(spineOf(canvasElement, 'd')).backgroundColor).toBe(
      'rgb(91, 141, 239)'
    )
  }
}

// RSD-11 — a consumer overrides the custom properties without touching a rule.
export const ThemeOverride: Story = {
  decorators: [
    (Story) => (
      <>
        <style>{`.deck-override { --section-deck-spine-width: 60px; --section-deck-bg: rgb(250, 240, 220); }`}</style>
        <Story />
      </>
    )
  ],
  args: { className: 'deck-override' },
  play: async ({ canvasElement }) => {
    await expect(getComputedStyle(sectionOf(canvasElement, 'a')).backgroundColor).toBe(
      'rgb(250, 240, 220)'
    )
    // The spine width from the stylesheet is the stack size.
    await scrollDeck(canvasElement, 500)
    await expect(leftsOf(canvasElement)).toEqual([0, 60, 120, 400])
  }
}

// RSD-13 — a parent that ignores the callbacks sees them reported and nothing change.
export const Controlled: Story = {
  render: (args) => <SectionDeck {...args} />,
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Pin Alpha' }))
    await expect(args.onPinChange).toHaveBeenCalledWith('a', true)
    await expect(canvas.getByRole('button', { name: 'Pin Alpha' })).toHaveAttribute(
      'aria-pressed',
      'false'
    )
    canvas.getByRole('separator', { name: 'Resize Alpha' }).focus()
    await userEvent.keyboard('{ArrowRight}')
    await expect(args.onResize).toHaveBeenCalledWith('a', 316)
    await expect(leftsOf(canvasElement)).toEqual([0, 300, 600, 900])
  }
}

// RSD-1 — no sections: an empty, named deck.
export const NoSections: Story = {
  args: { sections: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('group', { name: 'Sections' })).toBeInTheDocument()
    await expect(canvas.queryAllByRole('region')).toHaveLength(0)
  }
}

const tabSelect = fn()

// The deck as the content of a tab control's panel: it fills the panel and scrolls inside it, and
// keys pressed in the deck are left to it.
export const InsideTabControl: Story = {
  args: { keymap: scrollKeymap },
  render: (args) => (
    <TabControl
      tabs={[
        {
          id: 'p1',
          label: 'Project one',
          tabs: [
            { id: 'v1', label: 'Work' },
            { id: 'v2', label: 'Review' }
          ]
        }
      ]}
      selectedOuterId="p1"
      selectedInnerId="v1"
      outerLabel="Projects"
      innerLabel="Views"
      onSelect={tabSelect}
    >
      <Stateful {...args} />
    </TabControl>
  ),
  decorators: [
    (Story) => (
      <>
        <style>{`.deck-in-tabs > .tab-control { height: 100%; }`}</style>
        <div className="deck-in-tabs" style={{ width: 700, height: 320 }}>
          <Story />
        </div>
      </>
    )
  ],
  parameters: {
    a11y: { config: { rules: [{ id: 'aria-required-children', enabled: false }] } }
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const deck = deckOf(canvasElement)
    const panel = canvas.getByRole('tabpanel')
    await expect(deck.getBoundingClientRect().height).toBeGreaterThan(150)
    await expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth)
    await expect(deck.scrollWidth).toBeGreaterThan(deck.clientWidth)
    await scrollDeck(canvasElement, 400)
    await expect(sectionOf(canvasElement, 'a')).toHaveAttribute('data-collapsed', 'true')
    canvas.getByRole('separator', { name: 'Resize Beta' }).focus()
    await userEvent.keyboard('{ArrowRight}')
    await expect(canvas.getByRole('separator', { name: 'Resize Beta' })).toHaveFocus()
    await expect(canvas.getByRole('separator', { name: 'Resize Beta' })).toHaveAttribute(
      'aria-valuenow',
      '316'
    )
    // RSD-14: with a section focused, the tab control leaves the keys to the deck, which
    // scrolls.
    tabSelect.mockClear()
    focusSection(canvasElement, 'a')
    await userEvent.keyboard('l')
    await waitFor(() => expect(deck.scrollLeft).toBe(440))
    await expect(sectionOf(canvasElement, 'a')).toHaveFocus()
    await userEvent.keyboard('{ArrowRight}')
    await waitFor(() => expect(deck.scrollLeft).toBe(480))
    await expect(tabSelect).not.toHaveBeenCalled()
    await expect(sectionOf(canvasElement, 'a')).toHaveFocus()
    await scrollDeck(canvasElement, 0)
  }
}

// Dispatches a cancelable key press at an element, then its release, and reports whether the press
// came back prevented. A handler that stops propagation hides the event from listeners above it, so
// the event itself is read.
function pressed(target: HTMLElement, key: string): boolean {
  const code = key.length === 1 ? `Key${key.toUpperCase()}` : key
  const event = new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true })
  target.dispatchEvent(event)
  target.dispatchEvent(new KeyboardEvent('keyup', { key, code, bubbles: true, cancelable: true }))
  return event.defaultPrevented
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

// RSD-14 — with a section focused, a tap on l or h scrolls it 40px, animated, within its range; at
// the start the key is still consumed; sections lie as when scrolled by any other means.
export const ScrollsByKey: Story = {
  args: { keymap: scrollKeymap },
  play: async ({ canvasElement, userEvent }) => {
    const deck = deckOf(canvasElement)
    focusSection(canvasElement, 'a')
    await userEvent.keyboard('l')
    await expect(deck.scrollLeft).toBeLessThan(40)
    await waitFor(() => expect(deck.scrollLeft).toBe(40))
    await userEvent.keyboard('{ArrowRight}')
    await waitFor(() => expect(deck.scrollLeft).toBe(80))
    await userEvent.keyboard('h')
    await waitFor(() => expect(deck.scrollLeft).toBe(40))
    await userEvent.keyboard('{ArrowLeft}')
    await waitFor(() => expect(deck.scrollLeft).toBe(0))
    await expect(pressed(sectionOf(canvasElement, 'a'), 'h')).toBe(true)
    await pause(100)
    await expect(deck.scrollLeft).toBe(0)
    for (let i = 1; i <= 10; i++) {
      await userEvent.keyboard('l')
      await waitFor(() => expect(deck.scrollLeft).toBe(i * 40))
    }
    await expect(leftsOf(canvasElement)).toEqual([0, 40, 200, 500])
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-14 — holding a scroll key keeps the deck scrolling; a repeat of the key is consumed and does
// not step it; releasing stops it where it is.
export const ScrollsWhileHeld: Story = {
  args: { keymap: scrollKeymap },
  play: async ({ canvasElement, userEvent }) => {
    const deck = deckOf(canvasElement)
    focusSection(canvasElement, 'a')
    await userEvent.keyboard('{l>}')
    await waitFor(() => expect(deck.scrollLeft).toBeGreaterThan(100))
    const before = deck.scrollLeft
    const repeat = new KeyboardEvent('keydown', {
      key: 'l',
      code: 'KeyL',
      repeat: true,
      bubbles: true,
      cancelable: true
    })
    sectionOf(canvasElement, 'a').dispatchEvent(repeat)
    await expect(repeat.defaultPrevented).toBe(true)
    await expect(deck.scrollLeft).toBe(before)
    await waitFor(() => expect(deck.scrollLeft).toBeGreaterThan(before + 20))
    await userEvent.keyboard('{/l}')
    await pause(50)
    const stopped = deck.scrollLeft
    await expect(stopped).toBeGreaterThan(100)
    await pause(200)
    await expect(deck.scrollLeft).toBe(stopped)
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-14 — a key is told apart by its physical key: a release that yields another character, as
// with Shift held, still ends the scroll.
export const ReleaseWithShiftStops: Story = {
  args: { keymap: scrollKeymap },
  play: async ({ canvasElement, userEvent }) => {
    const deck = deckOf(canvasElement)
    focusSection(canvasElement, 'a')
    await userEvent.keyboard('{l>}')
    await waitFor(() => expect(deck.scrollLeft).toBeGreaterThan(100))
    sectionOf(canvasElement, 'a').dispatchEvent(
      new KeyboardEvent('keyup', { key: 'L', code: 'KeyL', bubbles: true })
    )
    await pause(50)
    const stopped = deck.scrollLeft
    await pause(200)
    await expect(deck.scrollLeft).toBe(stopped)
    await userEvent.keyboard('{/l}')
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-17 — a scroll key held down to the end of the range stops there, and the key is still
// consumed.
export const ScrollsToTheEnd: Story = {
  args: { keymap: scrollKeymap },
  play: async ({ canvasElement, userEvent }) => {
    const deck = deckOf(canvasElement)
    focusSection(canvasElement, 'a')
    await userEvent.keyboard('{l>}')
    await waitFor(() => expect(deck.scrollLeft).toBe(500), { timeout: 4000 })
    await expect(pressed(sectionOf(canvasElement, 'a'), 'l')).toBe(true)
    await userEvent.keyboard('{/l}')
    await expect(deck.scrollLeft).toBe(500)
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-17 — reaching the end of the range stops the scroll even with another scroll key still held:
// a tap on l at the right end does not hand over to the held h.
export const EndStopsDespiteHeldKey: Story = {
  args: { keymap: scrollKeymap },
  play: async ({ canvasElement, userEvent }) => {
    const deck = deckOf(canvasElement)
    await scrollDeck(canvasElement, 470)
    focusSection(canvasElement, 'a')
    await userEvent.keyboard('{h>}')
    await userEvent.keyboard('l')
    await waitFor(() => expect(deck.scrollLeft).toBe(500))
    await pause(250)
    await expect(deck.scrollLeft).toBe(500)
    await userEvent.keyboard('{/h}')
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-17 — the focused section losing focus stops a scroll under way.
export const StopsOnBlur: Story = {
  args: { keymap: scrollKeymap },
  play: async ({ canvasElement, userEvent }) => {
    const deck = deckOf(canvasElement)
    focusSection(canvasElement, 'a')
    await userEvent.keyboard('{l>}')
    await waitFor(() => expect(deck.scrollLeft).toBeGreaterThan(40))
    sectionOf(canvasElement, 'a').blur()
    await pause(50)
    const stopped = deck.scrollLeft
    await pause(200)
    await expect(deck.scrollLeft).toBe(stopped)
    await userEvent.keyboard('{/l}')
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-16 — pressing the other direction while one is held takes over; the release of the key that
// no longer drives the scroll changes nothing, so h carries the deck all the way back to the start.
export const LatestKeyWins: Story = {
  args: { keymap: scrollKeymap },
  play: async ({ canvasElement, userEvent }) => {
    const deck = deckOf(canvasElement)
    focusSection(canvasElement, 'a')
    await userEvent.keyboard('{l>}')
    await waitFor(() => expect(deck.scrollLeft).toBeGreaterThan(100))
    await userEvent.keyboard('{h>}')
    await userEvent.keyboard('{/l}')
    await waitFor(() => expect(deck.scrollLeft).toBe(0))
    await userEvent.keyboard('{/h}')
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-16 — releasing the key that drives the scroll while an earlier one is still held resumes the
// earlier key's direction: a tap on h during a held l scrolls left 40px, then right again.
export const ResumesHeldKey: Story = {
  args: { keymap: scrollKeymap },
  play: async ({ canvasElement, userEvent }) => {
    const deck = deckOf(canvasElement)
    focusSection(canvasElement, 'a')
    await userEvent.keyboard('{l>}')
    await waitFor(() => expect(deck.scrollLeft).toBeGreaterThan(200))
    let lowest = Infinity
    deck.addEventListener('scroll', () => (lowest = Math.min(lowest, deck.scrollLeft)))
    const at = deck.scrollLeft
    await userEvent.keyboard('h')
    await waitFor(() => expect(lowest).toBeLessThan(at - 15))
    await waitFor(() => expect(deck.scrollLeft).toBeGreaterThan(lowest + 40))
    await userEvent.keyboard('{/l}')
    await pause(50)
    const stopped = deck.scrollLeft
    await pause(200)
    await expect(deck.scrollLeft).toBe(stopped)
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-14 — a key pressed on anything inside the deck is not the deck's: the button and the pin
// toggle see it unprevented, and the resize handle keeps it for itself; the deck does not scroll.
export const IgnoresKeysFromInside: Story = {
  args: { keymap: scrollKeymap },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const deck = deckOf(canvasElement)
    const button = canvas.getByRole('button', { name: 'Gamma action' })
    button.focus()
    await userEvent.keyboard('l')
    await expect(pressed(button, 'l')).toBe(false)
    await expect(deck.scrollLeft).toBe(0)
    const pin = canvas.getByRole('button', { name: 'Pin Beta' })
    pin.focus()
    await userEvent.keyboard('l')
    await expect(pressed(pin, 'l')).toBe(false)
    await expect(deck.scrollLeft).toBe(0)
    const handle = canvas.getByRole('separator', { name: 'Resize Beta' })
    handle.focus()
    await userEvent.keyboard('l')
    await expect(pressed(handle, 'l')).toBe(false)
    await expect(deck.scrollLeft).toBe(0)
  }
}

// RSD-15 — a keymap replaces a command's chords and can disable one; keys with no command stay
// unprevented.
export const CustomKeymap: Story = {
  args: { keymap: { focusPrevious: [], focusNext: [], scrollRight: ['d'], scrollLeft: [] } },
  play: async ({ canvasElement, userEvent }) => {
    const deck = deckOf(canvasElement)
    focusSection(canvasElement, 'a')
    await userEvent.keyboard('d')
    await waitFor(() => expect(deck.scrollLeft).toBe(40))
    await userEvent.keyboard('l')
    await userEvent.keyboard('{ArrowRight}')
    await pause(250)
    await expect(deck.scrollLeft).toBe(40)
    await expect(pressed(sectionOf(canvasElement, 'a'), 'h')).toBe(false)
    await expect(deck.scrollLeft).toBe(40)
    await scrollDeck(canvasElement, 0)
  }
}
