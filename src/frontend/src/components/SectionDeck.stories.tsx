import type { Decorator, Meta, StoryObj } from '@storybook/react-vite'
import { createRef, useState, type JSX } from 'react'
import { expect, fn, spyOn, waitFor } from 'storybook/test'
import {
  SectionDeck,
  type DeckSection,
  type SectionDeckHandle,
  type SectionDeckProps
} from './SectionDeck'
import { TabControl } from './TabControl'
import type { OuterTab } from '../../../shared/tabs'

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

// Eight sections for the first story, which shows the deck; the others count on the four above.
const eightSections: DeckSection[] = [
  ...sections,
  {
    id: 'e',
    title: 'Epsilon',
    icon: '●',
    color: 'rgb(176, 58, 46)',
    onColor: 'rgb(255, 255, 255)',
    width: 300,
    content: text('Epsilon content')
  },
  {
    id: 'f',
    title: 'Zeta',
    icon: '★',
    color: 'rgb(0, 105, 115)',
    onColor: 'rgb(255, 255, 255)',
    width: 300,
    content: text('Zeta content')
  },
  {
    id: 'g',
    title: 'Eta',
    icon: '◐',
    color: 'rgb(120, 80, 20)',
    onColor: 'rgb(255, 255, 255)',
    width: 300,
    content: text('Eta content')
  },
  {
    id: 'h',
    title: 'Theta',
    icon: '▼',
    color: 'rgb(70, 70, 160)',
    onColor: 'rgb(255, 255, 255)',
    width: 300,
    content: text('Theta content')
  }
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

// Section `id` has DOM focus and is the deck's only tab stop (RSD-18, RSD-19).
async function expectFocused(root: HTMLElement, id: string): Promise<void> {
  await waitFor(() => expect(tabStopsOf(root)).toEqual([id]))
  await expect(sectionOf(root, id)).toHaveFocus()
}

// Section `id` lies within the deck's edges with nothing over it, once any reveal has ended.
async function expectInView(root: HTMLElement, id: string): Promise<void> {
  await waitFor(async () => {
    const lefts = leftsOf(root)
    const elements = [...root.querySelectorAll<HTMLElement>('.section-deck__section')]
    const index = elements.findIndex((el) => el.dataset.id === id)
    const right = lefts[index] + elements[index].offsetWidth
    await expect(lefts[index]).toBeGreaterThanOrEqual(0)
    await expect(right).toBeLessThanOrEqual(lefts[index + 1] ?? right)
    await expect(right).toBeLessThanOrEqual(deckOf(root).clientWidth)
  })
}

// Ids of the outer deck's sections in the tab order; a nested deck's are not among them.
const tabStopsOf = (root: HTMLElement): (string | undefined)[] =>
  [
    ...deckOf(root).querySelectorAll<HTMLElement>(
      ':scope > * > .section-deck__section[tabindex="0"]'
    )
  ].map((el) => el.dataset.id)

const spineOf = (root: HTMLElement, id: string): HTMLElement =>
  sectionOf(root, id).querySelector('.section-deck__spine') as HTMLElement

// Scrolls the deck and waits until the offset holds; the scroll event is dispatched first, so the deck
// has placed its sections by the time the next line runs. A reveal or a keyboard scroll under way
// writes its own offset on every frame, so the scroll is repeated until frames pass without that:
// otherwise the deck would move on, and the accessibility check might judge a half-faded spine.
async function scrollDeck(root: HTMLElement, to: number): Promise<void> {
  const deck = deckOf(root)
  await waitFor(async () => {
    deck.scrollLeft = to
    deck.dispatchEvent(new Event('scroll'))
    await frames(2)
    await expect(deck.scrollLeft).toBe(to)
  })
}

// RSD-1, RSD-12 — at the start the sections lie side by side, no spine shows, and the deck and its
// sections are named.
export const Default: Story = {
  args: { sections: eightSections },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole('group', { name: 'Sections' })).toBeInTheDocument()
    await expect(canvas.getByRole('region', { name: 'Alpha' })).toBeInTheDocument()
    await expect(canvas.getAllByRole('region')).toHaveLength(8)
    await expect(leftsOf(canvasElement)).toEqual([0, 300, 600, 900, 1200, 1500, 1800, 2100])
    await expect(canvas.queryByRole('button', { name: /^Show / })).toBeNull()
    const deck = deckOf(canvasElement)
    await expect(deck.scrollWidth).toBe(2400)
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

// RSD-9 — activating a spine, by pointer or by key, scrolls its section to the middle of the deck and
// focuses its element.
export const RevealsFromSpine: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const deck = deckOf(canvasElement)
    // The middle of a 700px deck puts a 300px section at 200, so Beta lands at 300 - 200 = 100.
    await scrollDeck(canvasElement, 500)
    await userEvent.click(canvas.getByRole('button', { name: 'Show Beta' }))
    await waitFor(() => expect(deck.scrollLeft).toBe(100))
    await expect(leftsOf(canvasElement)).toEqual([0, 200, 500, 800])
    await expectFocused(canvasElement, 'b')

    await scrollDeck(canvasElement, 500)
    canvas.getByRole('button', { name: 'Show Beta' }).focus()
    await userEvent.keyboard('{Enter}')
    await waitFor(() => expect(deck.scrollLeft).toBe(100))
    await expect(leftsOf(canvasElement)).toEqual([0, 200, 500, 800])
    await expectFocused(canvasElement, 'b')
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
// (default --color-accent #2d6cdf, --color-accent-text #ffffff).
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

// RSD-11 — a theme gives the tokens other values (--color-bg #16191d, --color-accent #5b8def).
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

const projects: OuterTab[] = [
  {
    id: 'p1',
    label: 'Project one',
    tabs: [
      { id: 'v1', label: 'Work' },
      { id: 'v2', label: 'Review' }
    ]
  },
  {
    id: 'p2',
    label: 'Project two',
    tabs: [
      { id: 'v3', label: 'Plan' },
      { id: 'v4', label: 'Notes' }
    ]
  }
]

// The four sections as another tab's own, with ids and titles that name the tab.
const sectionsOfTab = (tab: string, label: string): DeckSection[] =>
  sections.map((s) => ({
    ...s,
    id: `${tab}-${s.id}`,
    title: `${label} ${s.title}`,
    content: text(`${label} ${s.title} content`)
  }))

// A tab control whose owner remembers each outer tab's inner tab, and each inner tab's sections and
// focused section. One deck stays mounted and is given those of the selected tab (RSD-29). A deck per
// tab would take DOM focus with it when it unmounts, and the next key would reach neither control.
function DeckPerTab(props: SectionDeckProps): JSX.Element {
  const [outerId, setOuterId] = useState('p1')
  const [innerIds, setInnerIds] = useState<Record<string, string>>({ p1: 'v1', p2: 'v3' })
  const [decks, setDecks] = useState<Record<string, DeckSection[]>>(() => ({
    v1: props.sections,
    v2: sectionsOfTab('v2', 'Review'),
    v3: sectionsOfTab('v3', 'Plan'),
    v4: sectionsOfTab('v4', 'Notes')
  }))
  const [focusedIds, setFocusedIds] = useState<Record<string, string>>({})
  const innerId = innerIds[outerId]
  const patch = (id: string, change: Partial<DeckSection>): void =>
    setDecks((all) => ({
      ...all,
      [innerId]: all[innerId].map((s) => (s.id === id ? { ...s, ...change } : s))
    }))
  return (
    <TabControl
      tabs={projects}
      selectedOuterId={outerId}
      selectedInnerId={innerId}
      outerLabel="Projects"
      innerLabel="Views"
      onSelect={(level, id) => {
        tabSelect(level, id)
        if (level === 'outer') setOuterId(id)
        else setInnerIds((all) => ({ ...all, [outerId]: id }))
      }}
    >
      <SectionDeck
        {...props}
        sections={decks[innerId]}
        focusedId={focusedIds[innerId] ?? decks[innerId][0].id}
        onFocusChange={(id) => setFocusedIds((all) => ({ ...all, [innerId]: id }))}
        onPinChange={(id, pinned) => {
          props.onPinChange?.(id, pinned)
          patch(id, { pinned })
        }}
        onResize={(id, width) => {
          props.onResize?.(id, width)
          patch(id, { width })
        }}
      />
    </TabControl>
  )
}

// The deck as the content of a tab control's panel: it fills the panel and scrolls inside it,
// keeps the keys it has commands for, and leaves the tab control its chords, which switch tabs.
export const InsideTabControl: Story = {
  render: (args) => <DeckPerTab {...args} />,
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
    await userEvent.keyboard('{ArrowLeft}')
    // RSD-21: with a section focused, l moves section focus and the tab control does not react.
    tabSelect.mockClear()
    focusSection(canvasElement, 'b')
    await userEvent.keyboard('l')
    await expectFocused(canvasElement, 'c')
    await expect(tabSelect).not.toHaveBeenCalled()
    // RSD-20: the tab control's own chords, unknown to the deck, reach it from the section.
    // RSD-29: each tab comes back with the section it was left on, in view and with DOM focus, so the
    // next chord works too; a tab not seen before starts on its first section.
    const expectTab = async (outer: string, inner: string, focused: string): Promise<void> => {
      const selected = canvas.getAllByRole('tab', { selected: true })
      await expect(selected.map((tab) => tab.textContent)).toEqual([outer, inner])
      await expectFocused(canvasElement, focused)
      await expectInView(canvasElement, focused)
    }
    await userEvent.keyboard('h')
    await expectTab('Project one', 'Work', 'b')
    await userEvent.keyboard('{Shift>}L{/Shift}')
    await expect(tabSelect.mock.calls).toEqual([['outer', 'p2']])
    await expectTab('Project two', 'Plan', 'v3-a')
    await expect(canvas.getByRole('region', { name: 'Plan Alpha' })).toBeInTheDocument()
    await userEvent.keyboard('lll')
    await expectTab('Project two', 'Plan', 'v3-d')
    await userEvent.keyboard('{Shift>}H{/Shift}')
    await expectTab('Project one', 'Work', 'b')
    await userEvent.keyboard('{Shift>}L{/Shift}')
    await expectTab('Project two', 'Plan', 'v3-d')
    await userEvent.keyboard('{Shift>}K{/Shift}')
    await expectTab('Project two', 'Notes', 'v4-a')
    await userEvent.keyboard('{Shift>}J{/Shift}')
    await expectTab('Project two', 'Plan', 'v3-d')
    await userEvent.keyboard('{Shift>}H{/Shift}')
    await expectTab('Project one', 'Work', 'b')
    // The same by tab click.
    await userEvent.click(canvas.getByRole('tab', { name: 'Review' }))
    await expectTab('Project one', 'Review', 'v2-a')
    await userEvent.keyboard('lll')
    await expectTab('Project one', 'Review', 'v2-d')
    await userEvent.click(canvas.getByRole('tab', { name: 'Work' }))
    await expectTab('Project one', 'Work', 'b')
    await userEvent.click(canvas.getByRole('tab', { name: 'Review' }))
    await expectTab('Project one', 'Review', 'v2-d')
    await userEvent.click(canvas.getByRole('tab', { name: 'Work' }))
    focusSection(canvasElement, 'a')
    await expectFocused(canvasElement, 'a')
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

// Lets the deck's animation run: a keyboard scroll under way moves it on every frame.
async function frames(count: number): Promise<void> {
  for (let i = 0; i < count; i++) await new Promise((resolve) => requestAnimationFrame(resolve))
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

// RSD-14 — with a section focused, a tap on l or h scrolls it 40px, animated, within its range; at
// the start the key is still consumed; sections lie as when scrolled by any other means.
export const ScrollsByKey: Story = {
  args: { keymap: scrollKeymap },
  play: async ({ canvasElement, userEvent }) => {
    const deck = deckOf(canvasElement)
    focusSection(canvasElement, 'a')
    const clock = controlFrames()
    try {
      await userEvent.keyboard('l')
      clock.tick(50)
      await expect(deck.scrollLeft).toBe(18)
      clock.tick(100)
      await expect(deck.scrollLeft).toBe(40)
      await expect(clock.running()).toBe(false)
      await userEvent.keyboard('{ArrowRight}')
      clock.tick(150)
      await expect(deck.scrollLeft).toBe(80)
      await userEvent.keyboard('h')
      clock.tick(150)
      await expect(deck.scrollLeft).toBe(40)
      await userEvent.keyboard('{ArrowLeft}')
      clock.tick(150)
      await expect(deck.scrollLeft).toBe(0)
      await expect(pressed(sectionOf(canvasElement, 'a'), 'h')).toBe(true)
      clock.tick(100)
      await expect(deck.scrollLeft).toBe(0)
      for (let i = 1; i <= 10; i++) {
        await userEvent.keyboard('l')
        clock.tick(150)
        await expect(deck.scrollLeft).toBe(i * 40)
      }
      await expect(leftsOf(canvasElement)).toEqual([0, 40, 200, 500])
    } finally {
      clock.restore()
    }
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
    const clock = controlFrames()
    try {
      await userEvent.keyboard('{l>}')
      clock.tick(300)
      await expect(deck.scrollLeft).toBe(108)
      const repeat = new KeyboardEvent('keydown', {
        key: 'l',
        code: 'KeyL',
        repeat: true,
        bubbles: true,
        cancelable: true
      })
      sectionOf(canvasElement, 'a').dispatchEvent(repeat)
      await expect(repeat.defaultPrevented).toBe(true)
      await expect(deck.scrollLeft).toBe(108)
      clock.tick(100)
      await expect(deck.scrollLeft).toBe(144)
      await userEvent.keyboard('{/l}')
      clock.tick(16)
      await expect(deck.scrollLeft).toBe(144)
      await expect(clock.running()).toBe(false)
      clock.tick(200)
      await expect(deck.scrollLeft).toBe(144)
    } finally {
      clock.restore()
    }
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
    const clock = controlFrames()
    try {
      await userEvent.keyboard('{l>}')
      clock.tick(300)
      await expect(deck.scrollLeft).toBe(108)
      sectionOf(canvasElement, 'a').dispatchEvent(
        new KeyboardEvent('keyup', { key: 'L', code: 'KeyL', bubbles: true })
      )
      clock.tick(16)
      await expect(deck.scrollLeft).toBe(108)
      await expect(clock.running()).toBe(false)
      clock.tick(200)
      await expect(deck.scrollLeft).toBe(108)
      await userEvent.keyboard('{/l}')
    } finally {
      clock.restore()
    }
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
    const clock = controlFrames()
    try {
      await userEvent.keyboard('{l>}')
      clock.tick(1000)
      await expect(deck.scrollLeft).toBe(360)
      clock.tick(400)
      await expect(deck.scrollLeft).toBe(500)
      await expect(clock.running()).toBe(false)
      await expect(pressed(sectionOf(canvasElement, 'a'), 'l')).toBe(true)
      clock.tick(16)
      await expect(deck.scrollLeft).toBe(500)
      await userEvent.keyboard('{/l}')
      await expect(deck.scrollLeft).toBe(500)
    } finally {
      clock.restore()
    }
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
    const clock = controlFrames()
    try {
      await userEvent.keyboard('{h>}')
      clock.tick(25)
      await expect(deck.scrollLeft).toBe(461)
      await userEvent.keyboard('l')
      clock.tick(200)
      await expect(deck.scrollLeft).toBe(500)
      await expect(clock.running()).toBe(false)
      clock.tick(250)
      await expect(deck.scrollLeft).toBe(500)
      await userEvent.keyboard('{/h}')
    } finally {
      clock.restore()
    }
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
    const clock = controlFrames()
    try {
      await userEvent.keyboard('{l>}')
      clock.tick(300)
      await expect(deck.scrollLeft).toBe(108)
      await userEvent.keyboard('{h>}')
      await userEvent.keyboard('{/l}')
      clock.tick(100)
      await expect(deck.scrollLeft).toBe(72)
      clock.tick(200)
      await expect(deck.scrollLeft).toBe(0)
      await expect(clock.running()).toBe(false)
      await userEvent.keyboard('{/h}')
    } finally {
      clock.restore()
    }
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
    const clock = controlFrames()
    try {
      await userEvent.keyboard('{l>}')
      clock.tick(600)
      await expect(deck.scrollLeft).toBe(216)
      await userEvent.keyboard('h')
      clock.tick(50)
      await expect(deck.scrollLeft).toBe(198)
      clock.tick(100)
      await expect(deck.scrollLeft).toBe(176)
      clock.tick(200)
      await expect(deck.scrollLeft).toBe(248)
      await userEvent.keyboard('{/l}')
      clock.tick(16)
      await expect(deck.scrollLeft).toBe(248)
      await expect(clock.running()).toBe(false)
      clock.tick(200)
      await expect(deck.scrollLeft).toBe(248)
    } finally {
      clock.restore()
    }
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-14 — a key pressed on anything inside a section is not the deck's, whether it is bound to
// moving focus or to scrolling: it comes back unprevented, focus stays and the deck does not scroll.
export const IgnoresKeysFromInside: Story = {
  args: { keymap: { scrollLeft: ['a'], scrollRight: ['d'] } },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const deck = deckOf(canvasElement)
    const inside = [
      { element: canvas.getByRole('button', { name: 'Gamma action' }), section: 'c' },
      { element: canvas.getByRole('button', { name: 'Pin Beta' }), section: 'b' },
      { element: canvas.getByRole('separator', { name: 'Resize Beta' }), section: 'b' }
    ]
    for (const { element, section } of inside) {
      element.focus({ preventScroll: true })
      for (const key of ['h', 'l', 'd']) {
        await userEvent.keyboard(key)
        await expect(pressed(element, key)).toBe(false)
      }
      await frames(3)
      await expect(element).toHaveFocus()
      await expect(tabStopsOf(canvasElement)).toEqual([section])
      await expect(deck.scrollLeft).toBe(0)
    }
  }
}

// RSD-15 — a keymap replaces a command's chords and can disable one; keys with no command stay
// unprevented.
export const CustomKeymap: Story = {
  args: { keymap: { focusPrevious: [], focusNext: ['n'], scrollRight: ['d'] } },
  play: async ({ canvasElement, userEvent }) => {
    const deck = deckOf(canvasElement)
    focusSection(canvasElement, 'a')
    const clock = controlFrames()
    try {
      await userEvent.keyboard('n')
      await expectFocused(canvasElement, 'b')
      await userEvent.keyboard('d')
      clock.tick(150)
      await expect(deck.scrollLeft).toBe(40)
      await expect(clock.running()).toBe(false)
      for (const key of ['h', 'l', 'ArrowLeft', 'ArrowRight']) {
        await expect(pressed(sectionOf(canvasElement, 'b'), key)).toBe(false)
      }
      await expect(clock.running()).toBe(false)
      clock.tick(100)
      await expectFocused(canvasElement, 'b')
      await expect(deck.scrollLeft).toBe(40)
    } finally {
      clock.restore()
    }
    await scrollDeck(canvasElement, 0)
  }
}

// Dispatches a repeat of a held key where focus is.
function repeatKey(key: string): KeyboardEvent {
  const code = `Key${key.toUpperCase()}`
  const init = { key, code, repeat: true, bubbles: true, cancelable: true }
  const event = new KeyboardEvent('keydown', init)
  document.activeElement?.dispatchEvent(event)
  return event
}

// RSD-18, RSD-19, RSD-21 — the first section is focused to begin with and the only tab stop; l and h
// move focus one section on or back, once per key event, repeats included.
export const MovesFocusByKey: Story = {
  play: async ({ canvasElement, userEvent }) => {
    await expect(deckOf(canvasElement)).not.toHaveAttribute('tabindex')
    await expect(tabStopsOf(canvasElement)).toEqual(['a'])
    focusSection(canvasElement, 'a')
    await userEvent.keyboard('l')
    await expectFocused(canvasElement, 'b')
    await expect(repeatKey('l').defaultPrevented).toBe(true)
    await expectFocused(canvasElement, 'c')
    await expect(repeatKey('l').defaultPrevented).toBe(true)
    await expectFocused(canvasElement, 'd')
    await userEvent.keyboard('h')
    await expectFocused(canvasElement, 'c')
    await expect(repeatKey('h').defaultPrevented).toBe(true)
    await expectFocused(canvasElement, 'b')
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-22 — without wrap, focus stops at both ends and the key is still consumed.
export const FocusStopsAtEnds: Story = {
  play: async ({ canvasElement }) => {
    focusSection(canvasElement, 'a')
    await expect(pressed(sectionOf(canvasElement, 'a'), 'h')).toBe(true)
    await expectFocused(canvasElement, 'a')
    focusSection(canvasElement, 'd')
    await expect(pressed(sectionOf(canvasElement, 'd'), 'l')).toBe(true)
    await expectFocused(canvasElement, 'd')
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-22 — with wrap, focus goes on from the other end, revealing the section there.
export const FocusWraps: Story = {
  args: { wrap: true },
  play: async ({ canvasElement, userEvent }) => {
    const deck = deckOf(canvasElement)
    focusSection(canvasElement, 'a')
    await userEvent.keyboard('h')
    await expectFocused(canvasElement, 'd')
    await waitFor(() => expect(deck.scrollLeft).toBe(500))
    await userEvent.keyboard('l')
    await expectFocused(canvasElement, 'a')
    await waitFor(() => expect(deck.scrollLeft).toBe(0))
  }
}

// RSD-21 — moving focus reveals the section: one beyond the right edge is scrolled in, a collapsed
// one is opened.
export const FocusReveals: Story = {
  play: async ({ canvasElement, userEvent }) => {
    const deck = deckOf(canvasElement)
    await expect(leftsOf(canvasElement)[3]).toBeGreaterThanOrEqual(deck.clientWidth)
    focusSection(canvasElement, 'c')
    await expect(deck.scrollLeft).toBe(0)
    await userEvent.keyboard('l')
    await expectFocused(canvasElement, 'd')
    await waitFor(() => expect(leftsOf(canvasElement)[3]).toBe(deck.clientWidth - 300))

    const alpha = sectionOf(canvasElement, 'a')
    await expect(alpha).toHaveAttribute('data-collapsed', 'true')
    focusSection(canvasElement, 'b')
    await userEvent.keyboard('h')
    await expectFocused(canvasElement, 'a')
    await waitFor(() => expect(deck.scrollLeft).toBe(0))
    await expect(alpha).not.toHaveAttribute('data-collapsed')
    await expect(alpha.querySelector('.section-deck__body')).not.toHaveAttribute('inert')
    await expect(leftsOf(canvasElement)).toEqual([0, 300, 600, 900])
  }
}

// RSD-23 — a click on a control in a section makes that section the focused one and leaves focus on
// the control.
export const ContentFocusAdoptsSection: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const action = canvas.getByRole('button', { name: 'Gamma action' })
    await userEvent.click(action)
    await waitFor(() => expect(tabStopsOf(canvasElement)).toEqual(['c']))
    await expect(action).toHaveFocus()
    await scrollDeck(canvasElement, 0)
  }
}

// The browser's own pointer, which the story tests can drive: only it shows what a click focuses.
// Outside the tests, as in the showcase, there is none, and the simulated one stands in so that the
// story still plays; it picks what to focus by its own rules and so proves nothing about RSD-25.
async function pointerOr<T>(simulated: T): Promise<T | typeof import('vitest/browser').userEvent> {
  if (!('__vitest_browser__' in window)) return simulated
  return (await import('vitest/browser')).userEvent
}

// RSD-25 — a click on plain text focuses the section element, also when the content overflows, so
// the deck's keys work from there; text can still be selected with the mouse.
export const ClickFocusesSection: Story = {
  args: {
    sections: sections.map((s) => ({
      ...s,
      content: (
        <div style={{ height: 900 }}>
          <p>{s.title} text</p>
        </div>
      )
    }))
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const pointer = await pointerOr(userEvent)
    const words = canvas.getByText('Beta text')
    const scroller = words.closest('.section-deck__content') as HTMLElement
    await expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight)
    await pointer.click(words)
    await expectFocused(canvasElement, 'b')
    await pointer.tripleClick(words)
    await expect(getSelection()?.toString().trim()).toBe('Beta text')
    await expectFocused(canvasElement, 'b')
    await userEvent.keyboard('l')
    await expectFocused(canvasElement, 'c')
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-17, RSD-21 — moving focus ends a keyboard scroll although its key is still held: the deck stays
// where the reveal put it.
export const FocusMoveEndsScroll: Story = {
  args: { keymap: { scrollLeft: ['a'], scrollRight: ['d'] } },
  play: async ({ canvasElement, userEvent }) => {
    const deck = deckOf(canvasElement)
    focusSection(canvasElement, 'b')
    const clock = controlFrames()
    try {
      await userEvent.keyboard('{d>}')
      clock.tick(100)
      await expect(deck.scrollLeft).toBe(36)
      await userEvent.keyboard('l')
      await expectFocused(canvasElement, 'c')
      await expect(repeatKey('d').defaultPrevented).toBe(true)
      clock.tick(500)
      await expect(deck.scrollLeft).toBe(400)
      await expect(clock.running()).toBe(false)
      clock.tick(200)
      await expect(deck.scrollLeft).toBe(400)
      await userEvent.keyboard('{/d}')
    } finally {
      clock.restore()
    }
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-26 — a section that is fully visible takes focus without the deck scrolling, centred or not.
export const FocusKeepsScroll: Story = {
  play: async ({ canvasElement, userEvent }) => {
    const deck = deckOf(canvasElement)
    const offsets: number[] = []
    const record = (): void => void offsets.push(deck.scrollLeft)
    focusSection(canvasElement, 'a')
    deck.addEventListener('scroll', record)
    await userEvent.keyboard('l')
    await expectFocused(canvasElement, 'b')
    await frames(3)
    await expect(offsets).toEqual([])
    deck.removeEventListener('scroll', record)

    await scrollDeck(canvasElement, 500)
    focusSection(canvasElement, 'd')
    await frames(1)
    deck.addEventListener('scroll', record)
    await userEvent.keyboard('h')
    await expectFocused(canvasElement, 'c')
    await frames(3)
    await expect(offsets).toEqual([])
    deck.removeEventListener('scroll', record)
    await scrollDeck(canvasElement, 0)
  }
}

// Takes over animation frames and the clock, so that a reveal or a keyboard scroll runs only as a
// story ticks it, however busy the machine is.
function controlFrames(): {
  /** Moves the clock on and runs the frames that are waiting. */
  tick: (ms: number) => void
  /** Dispatches a wheel event now, and scrolls the deck as the browser would for it. */
  wheel: (deck: HTMLElement, to: number) => void
  /** Whether a frame is waiting, so something is still animating. */
  running: () => boolean
  restore: () => void
} {
  let time = 1000
  let nextId = 1
  const waiting = new Map<number, FrameRequestCallback>()
  const spies = [
    spyOn(performance, 'now').mockImplementation(() => time),
    spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      waiting.set(nextId, callback)
      return nextId++
    }),
    spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => void waiting.delete(id))
  ]
  return {
    tick: (ms) => {
      time += ms
      const due = [...waiting.values()]
      waiting.clear()
      due.forEach((callback) => callback(time))
    },
    wheel: (deck, to) => {
      const event = new WheelEvent('wheel', { deltaX: to - deck.scrollLeft, bubbles: true })
      Object.defineProperty(event, 'timeStamp', { value: time })
      deck.dispatchEvent(event)
      deck.scrollLeft = to
    },
    running: () => waiting.size > 0,
    restore: () => spies.forEach((spy) => spy.mockRestore())
  }
}

// RSD-21, RSD-27 — the section takes focus at once and the deck scrolls after it, over several
// frames, to where the section is in the middle.
export const RevealsSmoothly: Story = {
  play: async ({ canvasElement }) => {
    const deck = deckOf(canvasElement)
    focusSection(canvasElement, 'b')
    const clock = controlFrames()
    try {
      repeatKey('l')
      await expect(sectionOf(canvasElement, 'c')).toHaveFocus()
      await expect(deck.scrollLeft).toBe(0)
      const offsets = [0, 0, 0].map(() => {
        clock.tick(50)
        return deck.scrollLeft
      })
      await expect(offsets[0]).toBeGreaterThan(0)
      await expect(offsets[1]).toBeGreaterThan(offsets[0])
      await expect(offsets[2]).toBeGreaterThan(offsets[1])
      await expect(offsets[2]).toBeLessThan(400)
      clock.tick(50)
      await expect(deck.scrollLeft).toBe(400)
      await expect(clock.running()).toBe(false)
      await expect(leftsOf(canvasElement)).toEqual([0, 40, 200, 500])
    } finally {
      clock.restore()
    }
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-26, RSD-27 — a press during a reveal moves on from the section focused last, judges by where
// the reveal will end, and sends the deck there instead.
export const RetargetsReveal: Story = {
  play: async ({ canvasElement }) => {
    const deck = deckOf(canvasElement)
    focusSection(canvasElement, 'a')
    for (let i = 0; i < 3; i++) repeatKey('l')
    await expectFocused(canvasElement, 'd')
    await waitFor(() => expect(deck.scrollLeft).toBe(500))
    // On to Gamma, which is in view, then to Beta, which is not; back to Gamma, which is still in
    // view but would not be once Beta is in the middle.
    repeatKey('h')
    repeatKey('h')
    repeatKey('l')
    await expectFocused(canvasElement, 'c')
    await waitFor(() => expect(deck.scrollLeft).toBe(400))
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-27 — a reveal gives way to a scroll begun after it, by the user or by a scroll key, and does
// not take the deck back.
export const RevealGivesWay: Story = {
  args: { keymap: { scrollRight: ['d'] } },
  play: async ({ canvasElement }) => {
    const deck = deckOf(canvasElement)
    focusSection(canvasElement, 'b')
    const clock = controlFrames()
    try {
      repeatKey('l')
      clock.tick(50)
      clock.wheel(deck, 450)
      clock.tick(16)
      await expect(clock.running()).toBe(false)
      await expect(deck.scrollLeft).toBe(450)

      deck.scrollLeft = 0
      focusSection(canvasElement, 'b')
      repeatKey('l')
      pressed(sectionOf(canvasElement, 'c'), 'd')
      clock.tick(500)
      await expect(clock.running()).toBe(false)
      await expect(deck.scrollLeft).toBe(40)
    } finally {
      clock.restore()
    }
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-27 — what is left of a scroll begun before the reveal, such as trackpad momentum, does not end
// it: the deck reaches its target and stays there until the momentum has died down.
export const RevealOutlastsMomentum: Story = {
  play: async ({ canvasElement }) => {
    const deck = deckOf(canvasElement)
    focusSection(canvasElement, 'b')
    const clock = controlFrames()
    try {
      clock.wheel(deck, 20)
      repeatKey('l')
      for (let i = 0; i < 25; i++) {
        clock.wheel(deck, deck.scrollLeft + 15)
        clock.tick(16)
      }
      await expect(deck.scrollLeft).toBe(400)
      clock.tick(200)
      await expect(clock.running()).toBe(false)
      await expect(deck.scrollLeft).toBe(400)
      // The next scroll is the user's again.
      clock.wheel(deck, 300)
      clock.tick(16)
      await expect(deck.scrollLeft).toBe(300)
    } finally {
      clock.restore()
    }
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-27 — a section or the deck resized during a reveal sends it to the section's new middle.
export const RevealFollowsResize: Story = {
  play: async ({ canvas, canvasElement }) => {
    const deck = deckOf(canvasElement)
    const handle = canvas.getByRole('separator', { name: 'Resize Alpha' })
    focusSection(canvasElement, 'b')
    const clock = controlFrames()
    try {
      repeatKey('l')
      clock.tick(20)
      // Alpha grows from 300 to 400: Gamma starts at 700, and 200 in the middle makes it 500.
      pressed(handle, 'End')
      await waitFor(() => expect(handle).toHaveAttribute('aria-valuenow', '400'))
      clock.tick(200)
      await expect(deck.scrollLeft).toBe(500)

      deck.scrollLeft = 0
      focusSection(canvasElement, 'b')
      repeatKey('l')
      clock.tick(20)
      // Rendered before the resize, so that only the resize can redirect the reveal.
      await expectFocused(canvasElement, 'c')
      // The deck grows to 800: the middle is at 250, so 450.
      const frame = deck.parentElement as HTMLElement
      frame.style.width = '800px'
      // An observer made after the deck's own is told after it.
      await new Promise<void>((resolve) => {
        const observer = new ResizeObserver(() => {
          observer.disconnect()
          resolve()
        })
        observer.observe(deck)
      })
      clock.tick(200)
      await expect(deck.scrollLeft).toBe(450)
      frame.style.width = '700px'
    } finally {
      clock.restore()
    }
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-27 — with reduced motion preferred, the deck jumps.
export const RevealsWithoutMotion: Story = {
  play: async ({ canvasElement }) => {
    const deck = deckOf(canvasElement)
    const reduced = spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
    focusSection(canvasElement, 'b')
    repeatKey('l')
    const offset = deck.scrollLeft
    reduced.mockRestore()
    await expect(offset).toBe(400)
    await expectFocused(canvasElement, 'c')
    await scrollDeck(canvasElement, 0)
  }
}

// A deck whose parent removes sections, from buttons outside it.
function Removable(props: SectionDeckProps): JSX.Element {
  const [sections, setSections] = useState(props.sections)
  return (
    <>
      {props.sections.map(({ id, title }) => (
        <button
          key={id}
          type="button"
          onClick={() => setSections((all) => all.filter((s) => s.id !== id))}
        >
          Remove {title}
        </button>
      ))}
      <SectionDeck {...props} sections={sections} />
    </>
  )
}

// RSD-24 — the focused section is removed while its element has focus: the section now at its index
// is revealed and focused. `click()` presses the button without moving focus to it.
export const RemovesFocusedSection: Story = {
  render: (args) => <Removable {...args} />,
  play: async ({ canvas, canvasElement }) => {
    focusSection(canvasElement, 'c')
    canvas.getByRole('button', { name: 'Remove Gamma' }).click()
    await expectFocused(canvasElement, 'd')
    // Three sections are left, 900px in a 700px deck, so the reveal ends at the end of the range.
    await waitFor(() => expect(deckOf(canvasElement).scrollLeft).toBe(200))
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-24 — the same with focus on a control inside the removed section.
export const RemovesSectionWithFocusInside: Story = {
  render: (args) => <Removable {...args} />,
  play: async ({ canvas, canvasElement }) => {
    canvas.getByRole('button', { name: 'Gamma action' }).focus({ preventScroll: true })
    canvas.getByRole('button', { name: 'Remove Gamma' }).click()
    await expectFocused(canvasElement, 'd')
    await waitFor(() => expect(deckOf(canvasElement).scrollLeft).toBe(200))
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-27 — a section removed during a reveal shortens the scroll range, and the browser moves the
// deck into it; that is not the user scrolling, so the reveal goes on.
export const RevealOutlastsClamping: Story = {
  render: (args) => <Removable {...args} />,
  play: async ({ canvas, canvasElement }) => {
    const deck = deckOf(canvasElement)
    await scrollDeck(canvasElement, 500)
    focusSection(canvasElement, 'c')
    const clock = controlFrames()
    try {
      repeatKey('h')
      clock.tick(10)
      await expect(deck.scrollLeft).toBeGreaterThan(200)
      canvas.getByRole('button', { name: 'Remove Delta' }).click()
      await waitFor(() => expect(canvas.queryByRole('region', { name: 'Delta' })).toBeNull())
      await expect(deck.scrollLeft).toBeLessThanOrEqual(200)
      clock.tick(200)
      await expect(deck.scrollLeft).toBe(100)
      await expectFocused(canvasElement, 'b')
    } finally {
      clock.restore()
    }
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-24 — with focus outside the deck, only the tab stop moves: focus and the scroll offset stay.
export const RemovesSectionWithoutFocus: Story = {
  render: (args) => <Removable {...args} />,
  play: async ({ canvas, canvasElement }) => {
    focusSection(canvasElement, 'b')
    const outside = canvas.getByRole('button', { name: 'Remove Alpha' })
    outside.focus()
    await scrollDeck(canvasElement, 100)
    canvas.getByRole('button', { name: 'Remove Beta' }).click()
    await waitFor(() => expect(tabStopsOf(canvasElement)).toEqual(['c']))
    await expect(outside).toHaveFocus()
    await expect(deckOf(canvasElement).scrollLeft).toBe(100)
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-28 — every change the deck makes to the focused section is reported once: by key, by focus
// entering a section, from a spine and by removal; focus on the same section is no change.
export const ReportsFocusChanges: Story = {
  args: { onFocusChange: fn() },
  render: (args) => <Removable {...args} />,
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    const reported = (): unknown[] =>
      (args.onFocusChange as ReturnType<typeof fn>).mock.calls.map(([id]: unknown[]) => id)
    ;(args.onFocusChange as ReturnType<typeof fn>).mockClear()
    focusSection(canvasElement, 'a')
    await userEvent.keyboard('h')
    await expect(reported()).toEqual([])
    await userEvent.keyboard('l')
    await expect(reported()).toEqual(['b'])
    await userEvent.click(canvas.getByRole('button', { name: 'Gamma action' }))
    await expect(reported()).toEqual(['b', 'c'])
    await scrollDeck(canvasElement, 500)
    canvas.getByRole('button', { name: 'Show Alpha' }).click()
    await expectFocused(canvasElement, 'a')
    await expect(reported()).toEqual(['b', 'c', 'a'])
    canvas.getByRole('button', { name: 'Remove Alpha' }).click()
    await expectFocused(canvasElement, 'b')
    await expect(reported()).toEqual(['b', 'c', 'a', 'b'])
    await expectInView(canvasElement, 'b')
  }
}

// RSD-28, RSD-29 — the deck opens with the owner's `focusedId` focused and in view, and that decides
// also when the owner does not take up a reported change.
export const OwnerHoldsFocus: Story = {
  args: { focusedId: 'd', onFocusChange: fn() },
  play: async ({ args, canvasElement, userEvent }) => {
    await expect(tabStopsOf(canvasElement)).toEqual(['d'])
    await expect(deckOf(canvasElement).scrollLeft).toBe(500)
    await expect(args.onFocusChange).not.toHaveBeenCalled()
    focusSection(canvasElement, 'd')
    await userEvent.keyboard('h')
    await expect(args.onFocusChange).toHaveBeenCalledWith('c')
    await expect(args.onFocusChange).toHaveBeenCalledTimes(1)
    await expect(sectionOf(canvasElement, 'c')).toHaveFocus()
    await expect(tabStopsOf(canvasElement)).toEqual(['d'])
    await scrollDeck(canvasElement, 0)
  }
}

const swapReport = fn()

// An owner that switches between lists of sections and remembers the focused one of each. `same` has
// the ids of `one`, as two tabs of the same kind may; `none` and `part` are `two` while it loads.
function Swapping(props: SectionDeckProps): JSX.Element {
  const [list, setList] = useState('one')
  const [focusedIds, setFocusedIds] = useState<Record<string, string>>({
    one: 'b',
    two: 'two-d',
    same: 'd'
  })
  const second = sectionsOfTab('two', 'Second')
  const lists: Record<string, DeckSection[]> = {
    one: props.sections,
    two: second,
    same: props.sections,
    none: [],
    part: second.slice(0, 2)
  }
  const remembered = list === 'none' || list === 'part' ? 'two' : list
  return (
    <>
      {Object.keys(lists).map((name) => (
        <button key={name} type="button" onClick={() => setList(name)}>
          List {name}
        </button>
      ))}
      <SectionDeck
        {...props}
        sections={lists[list]}
        focusedId={focusedIds[remembered]}
        onFocusChange={(id) => {
          swapReport(list, id)
          setFocusedIds((all) => ({ ...all, [remembered]: id }))
        }}
      />
    </>
  )
}

// RSD-28, RSD-29 — given other sections with their focused one, the deck shows that one at once,
// moves DOM focus to it only if it had it, and reports nothing. `click()` leaves DOM focus alone.
export const SwapsSections: Story = {
  render: (args) => <Swapping {...args} />,
  play: async ({ canvas, canvasElement }) => {
    const deck = deckOf(canvasElement)
    const swap = async (name: string, focused: string): Promise<void> => {
      canvas.getByRole('button', { name: `List ${name}` }).click()
      await waitFor(() => expect(tabStopsOf(canvasElement)).toEqual([focused]))
    }
    swapReport.mockClear()
    const outside = canvas.getByRole('button', { name: 'List one' })
    outside.focus()
    const clock = controlFrames()
    try {
      await swap('two', 'two-d')
      await expect(outside).toHaveFocus()
      await expect(deck.scrollLeft).toBe(500)
      await swap('one', 'b')
      await expect(deck.scrollLeft).toBe(100)

      // A reveal under way for the old list ends with it.
      focusSection(canvasElement, 'b')
      repeatKey('h')
      await waitFor(() => expect(tabStopsOf(canvasElement)).toEqual(['a']))
      await expect(clock.running()).toBe(true)
      await swap('two', 'two-d')
      await expect(clock.running()).toBe(false)
      await expect(sectionOf(canvasElement, 'two-d')).toHaveFocus()
      await expect(deck.scrollLeft).toBe(500)
      await swap('one', 'a')
      await expect(sectionOf(canvasElement, 'a')).toHaveFocus()
      await expect(deck.scrollLeft).toBe(0)
      await expect(swapReport.mock.calls).toEqual([['one', 'a']])
    } finally {
      clock.restore()
    }

    // With the same ids only `focusedId` tells; the deck follows it as it follows a key.
    await swap('same', 'd')
    await expect(sectionOf(canvasElement, 'd')).toHaveFocus()
    await waitFor(() => expect(deck.scrollLeft).toBe(500))
    outside.focus()
    await swap('one', 'a')
    await expect(outside).toHaveFocus()
    await waitFor(() => expect(deck.scrollLeft).toBe(0))
    await expect(swapReport.mock.calls).toEqual([['one', 'a']])
  }
}

// RSD-28, RSD-29 — while the owner's section is not in the new list the deck focuses another without
// reporting it, so the remembered id stands and takes effect when its section arrives.
export const RememberedSectionArrivesLater: Story = {
  render: (args) => <Swapping {...args} />,
  play: async ({ canvas, canvasElement }) => {
    const show = (name: string): void =>
      canvas.getByRole('button', { name: `List ${name}` }).click()
    swapReport.mockClear()
    focusSection(canvasElement, 'b')
    show('part')
    await expectFocused(canvasElement, 'two-b')
    await expect(swapReport).not.toHaveBeenCalled()
    show('two')
    await expectFocused(canvasElement, 'two-d')
    await expectInView(canvasElement, 'two-d')

    // The same by way of an empty list.
    show('none')
    await waitFor(() => expect(tabStopsOf(canvasElement)).toEqual([]))
    show('part')
    await expectFocused(canvasElement, 'two-a')
    show('two')
    await expectFocused(canvasElement, 'two-d')
    await expectInView(canvasElement, 'two-d')
    await expect(swapReport).not.toHaveBeenCalled()
    show('one')
    await expectFocused(canvasElement, 'b')
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-29 — focus lost to an empty list comes back with the next sections, unless something else has
// taken it by then.
export const FocusSurvivesEmptyList: Story = {
  render: (args) => <Swapping {...args} />,
  play: async ({ canvas, canvasElement }) => {
    const list = (name: string): HTMLElement => canvas.getByRole('button', { name: `List ${name}` })
    const empty = async (): Promise<void> => {
      list('none').click()
      await waitFor(() => expect(tabStopsOf(canvasElement)).toEqual([]))
    }
    focusSection(canvasElement, 'b')
    await empty()
    await expect(document.body).toHaveFocus()
    list('two').click()
    await expectFocused(canvasElement, 'two-d')
    await expectInView(canvasElement, 'two-d')

    await empty()
    const outside = list('one')
    outside.focus()
    outside.click()
    await waitFor(() => expect(tabStopsOf(canvasElement)).toEqual(['b']))
    await expect(outside).toHaveFocus()
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-14, RSD-22, RSD-23 — focus entering a deck nested in a section makes that section the outer
// deck's focused one; the inner deck's keys, also at its ends, move nothing in the outer deck.
export const NestedDeck: Story = {
  args: {
    sections: sections.map((s) =>
      s.id === 'b'
        ? {
            ...s,
            content: (
              <SectionDeck
                label="Inner sections"
                sections={[
                  { id: 'x', title: 'Inner one', width: 200, content: text('One') },
                  { id: 'y', title: 'Inner two', width: 200, content: text('Two') }
                ]}
              />
            )
          }
        : s
    )
  },
  play: async ({ canvasElement, userEvent }) => {
    const deck = deckOf(canvasElement)
    const step = async (key: string, focused: string): Promise<void> => {
      await userEvent.keyboard(key)
      await expect(sectionOf(canvasElement, focused)).toHaveFocus()
      await expect(tabStopsOf(canvasElement)).toEqual(['b'])
      await expect(deck.scrollLeft).toBe(0)
    }
    await expect(tabStopsOf(canvasElement)).toEqual(['a'])
    focusSection(canvasElement, 'x')
    await waitFor(() => expect(tabStopsOf(canvasElement)).toEqual(['b']))
    await step('h', 'x')
    await step('l', 'y')
    await step('l', 'y')
    await step('h', 'x')
    // The inner deck's reveal has ended, so the accessibility check does not judge a half-faded spine.
    const inner = sectionOf(canvasElement, 'x').closest('.section-deck') as HTMLElement
    await waitFor(() => expect(inner.scrollLeft).toBe(0))
  }
}

// Content with a field, and before it everything that looks focusable but is not in the tab order.
const fieldContent = (name: string): JSX.Element => (
  <div>
    <button type="button" disabled>
      Disabled
    </button>
    <button type="button" tabIndex={-1}>
      Untabbable
    </button>
    <div inert>
      <button type="button">Inert</button>
    </div>
    <button type="button" style={{ visibility: 'hidden' }}>
      Invisible
    </button>
    <button type="button" style={{ display: 'none' }}>
      Not rendered
    </button>
    {/* An anchor without href reports a tab index of 0 and takes no focus. */}
    <a>Nowhere</a>
    <input aria-label={name} />
    <button type="button">{name} action</button>
  </div>
)

const withFields = sections.map((s) =>
  s.id === 'a' ? { ...s, content: fieldContent('Alpha name') } : s
)

// The keys an element itself gets, as its content would see them.
function keysOf(element: HTMLElement): string[] {
  const keys: string[] = []
  element.addEventListener('keydown', (event) => {
    if (event.key !== 'Shift') keys.push(event.key)
  })
  return keys
}

// RSD-30 — i on a section element focuses the first element in its content's tab order.
export const EntersContent: Story = {
  args: { sections: withFields },
  play: async ({ canvas, canvasElement, userEvent }) => {
    focusSection(canvasElement, 'a')
    await userEvent.keyboard('i')
    const field = canvas.getByRole('textbox', { name: 'Alpha name' })
    await expect(field).toHaveFocus()
    await expect(field).toHaveValue('')
  }
}

// RSD-30 — an editing host is in the tab order although it reports no tab index.
export const EntersEditor: Story = {
  args: {
    sections: sections.map((s) =>
      s.id === 'a'
        ? {
            ...s,
            content: (
              <div>
                <div contentEditable={false}>Not an editor</div>
                <div contentEditable suppressContentEditableWarning tabIndex={-1}>
                  Untabbable editor
                </div>
                <div
                  role="textbox"
                  aria-label="Editor"
                  contentEditable
                  suppressContentEditableWarning
                />
                <button type="button">After the editor</button>
              </div>
            )
          }
        : s
    )
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    focusSection(canvasElement, 'a')
    await userEvent.keyboard('i')
    await expect(canvas.getByRole('textbox', { name: 'Editor' })).toHaveFocus()
  }
}

// RSD-30 — with nothing to enter, i is consumed and focus stays on the section.
export const EntersNothingWithoutContent: Story = {
  play: async ({ canvasElement }) => {
    focusSection(canvasElement, 'b')
    await expect(pressed(sectionOf(canvasElement, 'b'), 'i')).toBe(true)
    await expectFocused(canvasElement, 'b')
  }
}

// RSD-10, RSD-30 — a collapsed section's content is not entered.
export const EntersNothingWhenCollapsed: Story = {
  args: { sections: withFields },
  play: async ({ canvasElement }) => {
    await scrollDeck(canvasElement, 400)
    await expect(sectionOf(canvasElement, 'a')).toHaveAttribute('data-collapsed', 'true')
    focusSection(canvasElement, 'a')
    await expect(pressed(sectionOf(canvasElement, 'a'), 'i')).toBe(true)
    await expectFocused(canvasElement, 'a')
  }
}

// RSD-31 — Escape in content focuses the section and never reaches the content; Shift+Escape and the
// deck's own keys do.
export const LeavesContent: Story = {
  args: { sections: withFields },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const field = canvas.getByRole('textbox', { name: 'Alpha name' })
    const keys = keysOf(field)
    field.focus()
    await userEvent.keyboard('{Shift>}{Escape}{/Shift}h')
    await expect(keys).toEqual(['Escape', 'h'])
    await expect(field).toHaveFocus()
    await expect(field).toHaveValue('h')
    keys.length = 0
    await userEvent.keyboard('{Escape}')
    await expectFocused(canvasElement, 'a')
    await expect(keys).toEqual([])
    await userEvent.keyboard('l')
    await expectFocused(canvasElement, 'b')
    await scrollDeck(canvasElement, 0)
  }
}

// RSD-15, RSD-31 — the keymap rebinds leaving; the default chord then belongs to the content.
export const LeavesContentByCustomKey: Story = {
  args: { sections: withFields, keymap: { leaveContent: ['Shift+Escape'] } },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const field = canvas.getByRole('textbox', { name: 'Alpha name' })
    const keys = keysOf(field)
    field.focus()
    await userEvent.keyboard('{Escape}')
    await expect(keys).toEqual(['Escape'])
    await expect(field).toHaveFocus()
    keys.length = 0
    await userEvent.keyboard('{Shift>}{Escape}{/Shift}')
    await expectFocused(canvasElement, 'a')
    await expect(keys).toEqual([])
  }
}

// RSD-31 — the Escape that cancels an input method's composition stays with the content.
export const ComposingKeepsEscape: Story = {
  args: { sections: withFields },
  play: async ({ canvas }) => {
    const field = canvas.getByRole('textbox', { name: 'Alpha name' })
    const keys = keysOf(field)
    field.focus()
    field.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
        isComposing: true
      })
    )
    await expect(keys).toEqual(['Escape'])
    await expect(field).toHaveFocus()
  }
}

// RSD-31 — in nested decks the key leaves one section at a time: from the inner content to the inner
// section, and from anything else of the inner deck to the outer section.
export const LeavesNestedContent: Story = {
  args: {
    sections: sections.map((s) =>
      s.id === 'b'
        ? {
            ...s,
            content: (
              <SectionDeck
                label="Inner sections"
                onPinChange={() => {}}
                sections={[
                  { id: 'x', title: 'Inner one', width: 200, content: fieldContent('Inner name') }
                ]}
              />
            )
          }
        : s
    )
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const leave = '{Escape}'
    const field = canvas.getByRole('textbox', { name: 'Inner name' })
    const keys = keysOf(field)
    field.focus()
    await userEvent.keyboard(leave)
    await expect(sectionOf(canvasElement, 'x')).toHaveFocus()
    await expect(keys).toEqual([])
    await userEvent.keyboard(leave)
    await expectFocused(canvasElement, 'b')
    canvas.getByRole('button', { name: 'Pin Inner one' }).focus()
    await userEvent.keyboard(leave)
    await expectFocused(canvasElement, 'b')
  }
}

const handle = createRef<SectionDeckHandle>()

// RCM-23, RCM-25 — the handle enters the focused section's content wherever focus is, and does nothing
// when that section has nothing to enter or is collapsed.
export const HandleEntersContent: Story = {
  args: { sections: withFields, ref: handle },
  play: async ({ canvas, canvasElement }) => {
    await expect(document.body).toHaveFocus()
    handle.current?.enterContent()
    await expect(canvas.getByRole('textbox', { name: 'Alpha name' })).toHaveFocus()
    focusSection(canvasElement, 'b')
    handle.current?.enterContent()
    await expectFocused(canvasElement, 'b')
    await scrollDeck(canvasElement, 400)
    focusSection(canvasElement, 'a')
    await expect(sectionOf(canvasElement, 'a')).toHaveAttribute('data-collapsed', 'true')
    handle.current?.enterContent()
    await expectFocused(canvasElement, 'a')
    await scrollDeck(canvasElement, 0)
  }
}

// An owner that moves the focus to Alpha when its button is pressed.
function FocusesAlpha(props: SectionDeckProps): JSX.Element {
  const [focusedId, setFocusedId] = useState('d')
  return (
    <>
      <button type="button" onClick={() => setFocusedId('a')}>
        Focus Alpha
      </button>
      <SectionDeck {...props} focusedId={focusedId} onFocusChange={setFocusedId} />
    </>
  )
}

// RSD-32, RCM-23 — the handle enters a section that a reveal under way has yet to uncover, also
// when no animation frame runs, as in a hidden window.
export const HandleEntersDuringReveal: Story = {
  args: { sections: withFields, ref: handle },
  render: (args) => <FocusesAlpha {...args} />,
  play: async ({ canvas, canvasElement }) => {
    await scrollDeck(canvasElement, 400)
    const alpha = sectionOf(canvasElement, 'a')
    const clock = controlFrames()
    try {
      canvas.getByRole('button', { name: 'Focus Alpha' }).click()
      await waitFor(() => expect(tabStopsOf(canvasElement)).toEqual(['a']))
      await expect(alpha).toHaveAttribute('data-collapsed', 'true')
      handle.current?.enterContent()
      await expect(canvas.getByRole('textbox', { name: 'Alpha name' })).toHaveFocus()
      await expect(deckOf(canvasElement).scrollLeft).toBe(0)
      await expect(clock.running()).toBe(false)
    } finally {
      clock.restore()
    }
  }
}

// RCM-24, RCM-25 — the handle leaves the focused section's content to the section, and does nothing
// when focus is not inside that content.
export const HandleLeavesContent: Story = {
  args: { sections: withFields, ref: handle },
  play: async ({ canvas, canvasElement }) => {
    handle.current?.leaveContent()
    await expect(document.body).toHaveFocus()
    canvas.getByRole('textbox', { name: 'Alpha name' }).focus()
    handle.current?.leaveContent()
    await expectFocused(canvasElement, 'a')
    const pin = canvas.getByRole('button', { name: 'Pin Alpha' })
    pin.focus()
    handle.current?.leaveContent()
    await expect(pin).toHaveFocus()
  }
}

// RSD-32, RCM-22, RCM-25 — the handle scrolls by 40px for each call, also for calls in a row,
// and stops at the ends of the range. During a reveal it goes on from where the reveal ends.
export const HandleScrolls: Story = {
  args: { ref: handle },
  play: async ({ canvasElement }) => {
    const deck = deckOf(canvasElement)
    handle.current?.scrollBy('left')
    await expect(deck.scrollLeft).toBe(0)
    handle.current?.scrollBy('right')
    handle.current?.scrollBy('right')
    await expect(deck.scrollLeft).toBe(80)
    handle.current?.scrollBy('left')
    await expect(deck.scrollLeft).toBe(40)
    const end = deck.scrollWidth - deck.clientWidth
    await scrollDeck(canvasElement, end - 10)
    handle.current?.scrollBy('right')
    await expect(deck.scrollLeft).toBe(end)

    await scrollDeck(canvasElement, 400)
    spineOf(canvasElement, 'a').click()
    handle.current?.scrollBy('right')
    await expect(deck.scrollLeft).toBe(40)
    await frames(5)
    await expect(deck.scrollLeft).toBe(40)
    await scrollDeck(canvasElement, 0)
  }
}

// RCM-25 — without sections the handle finds nothing to act on.
export const HandleWithoutSections: Story = {
  args: { sections: [], ref: handle },
  play: async ({ canvasElement }) => {
    handle.current?.enterContent()
    handle.current?.leaveContent()
    handle.current?.scrollBy('right')
    await expect(document.body).toHaveFocus()
    await expect(deckOf(canvasElement).scrollLeft).toBe(0)
  }
}
