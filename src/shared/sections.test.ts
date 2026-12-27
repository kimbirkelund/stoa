import { describe, it, expect } from 'vitest'
import {
  DEFAULT_MIN_WIDTH,
  RESIZE_STEP,
  REVEAL_MS,
  SCROLL_SPEED,
  SCROLL_STEP,
  clampWidth,
  defaultDeckKeymap,
  deckLayout,
  focusTarget,
  focusedAfterChange,
  focusedSection,
  isFullyVisible,
  isLeaveChord,
  isReplaced,
  resizeByKey,
  resolveDeckCommand,
  revealMotion,
  scrollMotion,
  restOffsets,
  revealScroll,
  revealTarget,
  scrollDelta,
  stackSize,
  type SectionMeasure
} from './sections'

// Unit tier (TDD): the pure section-deck rules — layout, overlap and spines (RSD-1..RSD-3), resting
// fully visible and scrolling out (RSD-4, RSD-5), pinning (RSD-6), resizing (RSD-8), reveal (RSD-9),
// keyboard scroll and keymap (RSD-14, RSD-15), entering and leaving content (RSD-30, RSD-31), the focused section (RSD-18, RSD-21, RSD-22, RSD-24)
// bringing it into view (RSD-26, RSD-27), and the
// focus and sections an owner gives (RSD-28, RSD-29).
const SPINE = 40
const FADE = 80
const plain = (...widths: number[]): SectionMeasure[] => widths.map((width) => ({ width }))
/** Sections from a spec like `P300 300`: a `P` prefix pins the section. */
const spec = (text: string): SectionMeasure[] =>
  text
    .split(' ')
    .map((s) => (s.startsWith('P') ? { width: +s.slice(1), pinned: true } : { width: +s }))
const rests = (text: string, viewport: number): number[] => restOffsets(spec(text), viewport, SPINE)
const lefts = (sections: SectionMeasure[], viewport: number, scroll: number): number[] =>
  deckLayout(sections, viewport, scroll, SPINE, FADE).map((p) => p.left)

describe('stackSize', () => {
  it('is the spine width for an unpinned section', () => {
    expect(stackSize({ width: 300 }, SPINE)).toBe(40)
  })

  it('is the full width for a pinned section', () => {
    expect(stackSize({ width: 300, pinned: true }, SPINE)).toBe(300)
  })

  it('never exceeds the section width', () => {
    expect(stackSize({ width: 24 }, SPINE)).toBe(24)
  })
})

describe('restOffsets (RSD-4)', () => {
  it('is the stack position while every section is centred beside the stack', () => {
    expect(restOffsets(plain(300, 300, 300, 300), 700, SPINE)).toEqual([0, 40, 80, 120])
  })

  it('counts a pinned section at its full width', () => {
    expect(rests('P300 300 300', 700)).toEqual([0, 300, 300])
    expect(rests('P300 300 300 300', 700)).toEqual([0, 300, 300, 300])
    expect(rests('P300 300 300 300', 1000)).toEqual([0, 300, 340, 350])
  })

  it('moves a pinned section out only when a section would not fit beside it (RSD-4)', () => {
    expect(rests('P300 300 300', 500)).toEqual([0, 200, 200])
    expect(rests('P500 300', 400)).toEqual([0, 100])
  })

  it('keeps the walls of later pinned sections apart (RSD-4)', () => {
    expect(rests('300 P300 300 300', 700)).toEqual([0, 40, 340, 340])
    expect(rests('300 P300 300 300', 500)).toEqual([0, 40, 200, 200])
    expect(rests('P200 300 P200 300 300', 900)).toEqual([0, 200, 240, 440, 440])
  })

  it('rests a section no further right than its centred position', () => {
    expect(restOffsets(plain(300, 300, 300, 300), 400, SPINE)).toEqual([0, 40, 50, 50])
  })

  it('rests a section wider than the deck at the left edge', () => {
    expect(restOffsets(plain(300, 300, 500), 400, SPINE)).toEqual([0, 40, 0])
  })

  it('never shifts a later section by less than an earlier one', () => {
    expect(restOffsets(plain(300, 300, 380, 100), 400, SPINE)).toEqual([0, 40, 10, 50])
  })

  it('is empty for no sections', () => {
    expect(restOffsets([], 400, SPINE)).toEqual([])
  })
})

describe('deckLayout', () => {
  const four = plain(300, 300, 300, 300)
  const pinnedFirst = (...rest: number[]): SectionMeasure[] => [
    { width: 300, pinned: true },
    ...plain(...rest)
  ]

  it('lays sections side by side at the start of the scroll range (RSD-1)', () => {
    const layout = deckLayout(four, 700, 0, SPINE, FADE)
    expect(layout.map((p) => p.left)).toEqual([0, 300, 600, 900])
    expect(layout.map((p) => p.visible)).toEqual([300, 300, 300, 300])
    expect(layout.every((p) => p.spineOpacity === 0 && !p.collapsed && p.push === 0)).toBe(true)
  })

  it('holds a section at its stack position while later ones move over it (RSD-2)', () => {
    expect(lefts(four, 700, 100)).toEqual([0, 200, 500, 800])
    expect(lefts(four, 700, 400)).toEqual([0, 40, 200, 500])
  })

  it('reports the width left visible by the next section (RSD-2)', () => {
    expect(deckLayout(four, 700, 100, SPINE, FADE).map((p) => p.visible)).toEqual([
      200, 300, 300, 300
    ])
  })

  it('fades the spine in over the fade distance (RSD-3)', () => {
    const at = (scroll: number): number =>
      deckLayout(four, 700, scroll, SPINE, FADE)[0].spineOpacity
    expect(at(180)).toBe(0)
    expect(at(220)).toBeCloseTo(0.5)
    expect(at(260)).toBe(1)
    expect(at(400)).toBe(1)
  })

  it('marks a section collapsed once only its spine shows (RSD-3)', () => {
    expect(deckLayout(four, 700, 259, SPINE, FADE)[0].collapsed).toBe(false)
    expect(deckLayout(four, 700, 260, SPINE, FADE)[0].collapsed).toBe(true)
  })

  it('never collapses or fades the last section', () => {
    const last = deckLayout(four, 700, 500, SPINE, FADE)[3]
    expect(last).toMatchObject({ left: 400, visible: 300, spineOpacity: 0, collapsed: false })
  })

  it('leaves an uncovered narrow section without spine or collapse (RSD-3)', () => {
    const layout = deckLayout(plain(100, 100), 700, 0, SPINE, FADE)
    expect(layout[0]).toMatchObject({ visible: 100, spineOpacity: 0, collapsed: false })
  })

  it('shows no spine on a pinned section pushed partly out (RSD-6)', () => {
    const layout = deckLayout(pinnedFirst(300, 300), 500, 200, SPINE, FADE)
    expect(layout[0]).toMatchObject({ left: -100, spineOpacity: 0, collapsed: false })
  })

  it('shows a covered spine at full opacity when the fade distance is 0 (RSD-3)', () => {
    const at = (scroll: number): number => deckLayout(four, 700, scroll, SPINE, 0)[0].spineOpacity
    expect(at(100)).toBe(1)
    expect(at(0)).toBe(0)
  })

  it('keeps a section centred and uncovered before the stack scrolls out (RSD-4)', () => {
    expect(lefts(four, 400, 500)).toEqual([0, 40, 100, 400])
  })

  it('pushes the stack out left, leftmost first (RSD-5)', () => {
    expect(lefts(four, 400, 530)).toEqual([-10, 30, 70, 370])
    expect(lefts(four, 400, 550)).toEqual([-30, 10, 50, 350])
    expect(lefts(four, 400, 800)).toEqual([-30, 10, 50, 100])
  })

  it('reports the push (RSD-5)', () => {
    expect(deckLayout(four, 400, 800, SPINE, FADE).map((p) => p.push)).toEqual([-30, -30, 0, 0])
  })

  it('pushes the whole stack out for a section wider than the deck (RSD-5)', () => {
    const layout = lefts(plain(300, 300, 500), 400, 600)
    expect(layout[2]).toBe(0)
    expect(layout[0]).toBeLessThan(0)
  })

  it('stops the next section at a pinned section’s right edge (RSD-6)', () => {
    const layout = deckLayout(pinnedFirst(300, 300, 300), 1000, 200, SPINE, FADE)
    expect(layout.map((p) => p.left)).toEqual([0, 300, 400, 700])
    expect(layout[0]).toMatchObject({ visible: 300, spineOpacity: 0, collapsed: false })
  })

  it('keeps a pinned section in view while a later section can still fit (RSD-6)', () => {
    const layout = deckLayout(spec('P300 300 300'), 700, 200, SPINE, FADE)
    expect(layout.map((p) => p.left)).toEqual([0, 300, 400])
    expect(layout[0].push).toBe(0)
  })

  it('slides a collapsed spine under the pinned section before it (RSD-5, RSD-6)', () => {
    const four = spec('P300 300 300 300')
    expect(lefts(four, 700, 200)).toEqual([0, 300, 400, 700])
    expect(lefts(four, 700, 300)).toEqual([0, 260, 300, 600])
    expect(lefts(four, 700, 500)).toEqual([0, 260, 300, 400])
    expect(lefts(spec('P300 300 300 300'), 1000, 200)).toEqual([0, 300, 400, 700])
  })

  it('moves a pinned section out left only when a later section must fit (RSD-6)', () => {
    const three = spec('P300 300 300')
    expect(lefts(three, 500, 200)).toEqual([-100, 200, 400])
    expect(lefts(three, 500, 400)).toEqual([-100, 160, 200])
    const layout = deckLayout(three, 500, 200, SPINE, FADE)
    expect(layout[0]).toMatchObject({ spineOpacity: 0, collapsed: false })
    expect(lefts(spec('P500 300'), 400, 400)).toEqual([-400, 100])
  })

  it('lays out a pinned section in the middle of the stack (RSD-5, RSD-6)', () => {
    const four = spec('300 P300 300 300')
    expect(lefts(four, 700, 500)).toEqual([0, 40, 340, 400])
    expect(lefts(four, 500, 400)).toEqual([-140, -100, 200, 500])
    expect(lefts(four, 500, 700)).toEqual([-140, -100, 160, 200])
  })

  it('stops each section at the nearest pinned wall (RSD-6)', () => {
    expect(lefts(spec('P200 300 P200 300 300'), 900, 400)).toEqual([0, 200, 240, 440, 600])
  })

  it('clamps a scroll offset outside the range', () => {
    expect(lefts(four, 700, -50)).toEqual(lefts(four, 700, 0))
    expect(lefts(four, 700, 9999)).toEqual(lefts(four, 700, 500))
  })

  it('leaves everything in place when the deck is wider than its sections', () => {
    expect(lefts(plain(200, 200), 1000, 0)).toEqual([0, 200])
  })

  it('is empty for no sections', () => {
    expect(deckLayout([], 700, 0, SPINE, FADE)).toEqual([])
  })
})

describe('revealScroll (RSD-9)', () => {
  const four = plain(300, 300, 300, 300)

  it('is the offset at which the section sits in the middle of the deck', () => {
    expect(revealScroll(four, 1, 700, SPINE)).toBe(100)
    expect(revealScroll(four, 2, 700, SPINE)).toBe(400)
    expect(deckLayout(four, 700, 400, SPINE, FADE)[2]).toMatchObject({ left: 200, visible: 300 })
  })

  it('is clamped to the scroll range', () => {
    expect(revealScroll(four, 0, 700, SPINE)).toBe(0)
    expect(revealScroll(four, 3, 700, SPINE)).toBe(500)
  })

  it('puts the section beside a pinned section that reaches past the middle', () => {
    const sections = spec('P300 300 300 300')
    expect(revealScroll(sections, 2, 700, SPINE)).toBe(300)
    expect(lefts(sections, 700, 300)).toEqual([0, 260, 300, 600])
  })

  it('puts the section over a pinned section only when it would not fit beside it', () => {
    const sections = spec('P300 300 300')
    expect(revealScroll(sections, 1, 500, SPINE)).toBe(100)
    expect(lefts(sections, 500, 100)).toEqual([-100, 200, 500])
  })

  it('puts a section wider than the deck at the left edge', () => {
    expect(revealScroll(plain(300, 900, 300), 1, 700, SPINE)).toBe(300)
  })

  it('is 0 for an unknown index', () => {
    expect(revealScroll(four, 7, 700, SPINE)).toBe(0)
    expect(revealScroll(four, -1, 700, SPINE)).toBe(0)
  })
})

describe('isFullyVisible (RSD-26)', () => {
  /** Which sections are fully visible at a scroll offset. */
  const visible = (text: string, viewport: number, scroll: number): boolean[] =>
    spec(text).map((_, i) => isFullyVisible(spec(text), i, viewport, scroll, SPINE))

  it('is false for a section cut off by the deck edge, covered or collapsed', () => {
    expect(visible('300 300 300 300', 700, 0)).toEqual([true, true, false, false])
    expect(visible('300 300 300 300', 700, 100)).toEqual([false, true, false, false])
    expect(visible('300 300 300 300', 700, 500)).toEqual([false, false, true, true])
  })

  it('is true for a pinned section with others under it, false once it is pushed out', () => {
    expect(visible('300 P300 300 300', 700, 500)).toEqual([false, true, false, true])
    expect(visible('P300 300 300', 500, 100)).toEqual([false, true, false])
  })

  it('is false for a section no wider than a spine that lies under a pinned one', () => {
    expect(lefts(spec('P300 30 300 300'), 500, 200)[1]).toBe(170)
    expect(visible('P300 30 300 300', 500, 200)[1]).toBe(false)
  })

  it('takes a section wider than the deck as visible while it fills the deck', () => {
    const at = (scroll: number): boolean => visible('300 900 300', 700, scroll)[1]
    expect([200, 300, 500, 600].map(at)).toEqual([false, true, true, false])
  })

  it('tolerates a scroll offset rounded by less than a pixel', () => {
    expect(visible('300 300 300 300', 700, 199.5)[2]).toBe(true)
    expect(visible('300 300 300 300', 700, 198)[2]).toBe(false)
  })

  it('is false for an unknown index', () => {
    expect(isFullyVisible(plain(300), 1, 700, 0, SPINE)).toBe(false)
    expect(isFullyVisible(plain(300), -1, 700, 0, SPINE)).toBe(false)
  })
})

describe('revealTarget (RSD-26)', () => {
  const four = plain(300, 300, 300, 300)

  it('is null for a section that is fully visible, centred or not', () => {
    expect(revealTarget(four, 1, 700, 0, SPINE)).toBeNull()
    expect(revealTarget(four, 2, 700, 500, SPINE)).toBeNull()
  })

  it('is the reveal offset otherwise', () => {
    expect(revealTarget(four, 2, 700, 0, SPINE)).toBe(400)
    expect(revealTarget(four, 1, 700, 500, SPINE)).toBe(100)
  })

  it.each([
    '300 300 300 300',
    'P300 300 300 300',
    '300 P300 300 P200 300',
    'P300 P300 P300',
    '300 900 300',
    'P300 900 300',
    '300 P900 300',
    '300 900',
    '30 P300 30 300',
    '200 200'
  ])('is null once a section of %s has been revealed, so nothing scrolls twice', (text) => {
    const sections = spec(text)
    for (const viewport of [320, 400, 500, 701, 1000]) {
      sections.forEach((_, i) => {
        const scroll = revealScroll(sections, i, viewport, SPINE)
        expect([viewport, i, revealTarget(sections, i, viewport, scroll, SPINE)]).toEqual([
          viewport,
          i,
          null
        ])
      })
    }
  })
})

describe('revealMotion (RSD-27)', () => {
  it('runs from the start to the target, slowing down, in either direction', () => {
    expect(revealMotion(100, 500, 0)).toEqual({ left: 100, done: false })
    const half = revealMotion(100, 500, REVEAL_MS / 2)
    expect(half.left).toBeGreaterThan(300)
    expect(half.left).toBeLessThan(500)
    expect(half.done).toBe(false)
    expect(revealMotion(500, 100, REVEAL_MS / 2).left).toBeCloseTo(600 - half.left)
  })

  it('ends exactly on the target', () => {
    expect(revealMotion(100, 433.5, REVEAL_MS)).toEqual({ left: 433.5, done: true })
    expect(revealMotion(100, 433.5, REVEAL_MS * 9)).toEqual({ left: 433.5, done: true })
  })

  it('stays at the start for a time before it', () => {
    expect(revealMotion(100, 500, -5)).toEqual({ left: 100, done: false })
  })
})

describe('clampWidth (RSD-8)', () => {
  it('keeps a width within the bounds', () => {
    expect(clampWidth(300, 200, 400)).toBe(300)
  })

  it('clamps to the minimum and the maximum', () => {
    expect(clampWidth(100, 200, 400)).toBe(200)
    expect(clampWidth(900, 200, 400)).toBe(400)
  })

  it('defaults to the default minimum and no maximum', () => {
    expect(clampWidth(10)).toBe(DEFAULT_MIN_WIDTH)
    expect(clampWidth(100000)).toBe(100000)
  })

  it('lets the minimum win over a smaller maximum', () => {
    expect(clampWidth(300, 400, 200)).toBe(400)
  })

  it('rounds to whole pixels', () => {
    expect(clampWidth(300.6, 200, 400)).toBe(301)
  })
})

describe('resizeByKey (RSD-8)', () => {
  const bounds = { width: 300, minWidth: 200, maxWidth: 400 }

  it('steps narrower and wider', () => {
    expect(resizeByKey('ArrowLeft', bounds)).toBe(300 - RESIZE_STEP)
    expect(resizeByKey('ArrowRight', bounds)).toBe(300 + RESIZE_STEP)
  })

  it('clamps a step to the bounds', () => {
    expect(resizeByKey('ArrowLeft', { ...bounds, width: 205 })).toBe(200)
    expect(resizeByKey('ArrowRight', { ...bounds, width: 395 })).toBe(400)
  })

  it('jumps to the minimum and the maximum', () => {
    expect(resizeByKey('Home', bounds)).toBe(200)
    expect(resizeByKey('End', bounds)).toBe(400)
  })

  it('is null for End without a maximum and for any other key', () => {
    expect(resizeByKey('End', { width: 300 })).toBeNull()
    expect(resizeByKey('x', bounds)).toBeNull()
  })

  it('is null when the width would not change', () => {
    expect(resizeByKey('ArrowLeft', { ...bounds, width: 200 })).toBeNull()
    expect(resizeByKey('Home', { ...bounds, width: 200 })).toBeNull()
  })
})

describe('resolveDeckCommand (RSD-14, RSD-15, RSD-21, RSD-30)', () => {
  it('resolves the default chords', () => {
    expect(resolveDeckCommand('h')).toBe('focusPrevious')
    expect(resolveDeckCommand('l')).toBe('focusNext')
  })

  it('binds entering content to i (RSD-30)', () => {
    expect(resolveDeckCommand('i')).toBe('enterContent')
  })

  it('rebinds and disables entering content', () => {
    expect(resolveDeckCommand('Enter', { enterContent: ['Enter'] })).toBe('enterContent')
    expect(resolveDeckCommand('i', { enterContent: ['Enter'] })).toBeNull()
    expect(resolveDeckCommand('i', { enterContent: [] })).toBeNull()
  })

  it('leaves the scroll commands unbound by default', () => {
    expect(defaultDeckKeymap.scrollLeft).toEqual([])
    expect(defaultDeckKeymap.scrollRight).toEqual([])
  })

  it('is null for unbound chords and for any modifier', () => {
    for (const chord of [
      'j',
      'k',
      'I',
      'Ctrl+i',
      'Alt+i',
      'Meta+i',
      'ArrowLeft',
      'ArrowRight',
      'Shift+L',
      'Ctrl+h',
      'H'
    ]) {
      expect(resolveDeckCommand(chord)).toBeNull()
    }
  })

  it('binds the scroll commands through an override and keeps the focus defaults', () => {
    const overrides = { scrollLeft: ['ArrowLeft'], scrollRight: ['ArrowRight', 'd'] }
    expect(resolveDeckCommand('ArrowLeft', overrides)).toBe('scrollLeft')
    expect(resolveDeckCommand('ArrowRight', overrides)).toBe('scrollRight')
    expect(resolveDeckCommand('d', overrides)).toBe('scrollRight')
    expect(resolveDeckCommand('h', overrides)).toBe('focusPrevious')
    expect(resolveDeckCommand('l', overrides)).toBe('focusNext')
  })

  it('replaces a command’s chords entirely and keeps the other command’s defaults', () => {
    const overrides = { focusPrevious: ['a'] }
    expect(resolveDeckCommand('a', overrides)).toBe('focusPrevious')
    expect(resolveDeckCommand('h', overrides)).toBeNull()
    expect(resolveDeckCommand('l', overrides)).toBe('focusNext')
  })

  it('disables a command with an empty array', () => {
    const overrides = { focusNext: [] }
    expect(resolveDeckCommand('l', overrides)).toBeNull()
    expect(resolveDeckCommand('h', overrides)).toBe('focusPrevious')
  })

  it('gives a chord bound to several commands to the focus command', () => {
    expect(resolveDeckCommand('h', { scrollLeft: ['h'] })).toBe('focusPrevious')
  })

  it('does not change the default keymap', () => {
    resolveDeckCommand('h', { focusPrevious: [], scrollLeft: ['h'] })
    expect(defaultDeckKeymap).toEqual({
      focusPrevious: ['h'],
      focusNext: ['l'],
      scrollLeft: [],
      scrollRight: [],
      enterContent: ['i'],
      leaveContent: ['Escape']
    })
  })
})

describe('isLeaveChord (RSD-31)', () => {
  it('is Escape by default', () => {
    expect(isLeaveChord('Escape')).toBe(true)
  })

  it.each(['Shift+Escape', 'Ctrl+Escape', 'Alt+Escape', 'Meta+Escape', 'i', 'h'])(
    'is not %s by default',
    (chord) => {
      expect(isLeaveChord(chord)).toBe(false)
    }
  )

  it('is rebound and disabled by the keymap', () => {
    const overrides = { leaveContent: ['Shift+Escape', 'Ctrl+q'] }
    expect(isLeaveChord('Shift+Escape', overrides)).toBe(true)
    expect(isLeaveChord('Ctrl+q', overrides)).toBe(true)
    expect(isLeaveChord('Escape', overrides)).toBe(false)
    expect(isLeaveChord('Escape', { leaveContent: [] })).toBe(false)
  })

  it('keeps its default when only other commands are overridden', () => {
    expect(isLeaveChord('Escape', { enterContent: ['Enter'] })).toBe(true)
  })

  it('is no command on a section element, so a chord can serve in both places', () => {
    expect(resolveDeckCommand('Escape')).toBeNull()
    const overrides = { enterContent: ['F2'], leaveContent: ['F2'] }
    expect(resolveDeckCommand('F2', overrides)).toBe('enterContent')
    expect(isLeaveChord('F2', overrides)).toBe(true)
  })
})

describe('focusTarget (RSD-21, RSD-22)', () => {
  const ids = ['a', 'b', 'c']

  it('is the section before or after the focused one', () => {
    expect(focusTarget(ids, 'b', -1, false)).toBe('a')
    expect(focusTarget(ids, 'b', 1, false)).toBe('c')
  })

  it('is null past either end without wrap', () => {
    expect(focusTarget(ids, 'a', -1, false)).toBeNull()
    expect(focusTarget(ids, 'c', 1, false)).toBeNull()
  })

  it('continues from the other end with wrap', () => {
    expect(focusTarget(ids, 'a', -1, true)).toBe('c')
    expect(focusTarget(ids, 'c', 1, true)).toBe('a')
    expect(focusTarget(ids, 'a', 1, true)).toBe('b')
  })

  it.each([false, true])('is null when there is nothing to move to (wrap %s)', (wrap) => {
    for (const delta of [-1, 1] as const) {
      expect(focusTarget([], null, delta, wrap)).toBeNull()
      expect(focusTarget([], 'a', delta, wrap)).toBeNull()
      expect(focusTarget(['a'], 'a', delta, wrap)).toBeNull()
      expect(focusTarget(ids, 'x', delta, wrap)).toBeNull()
      expect(focusTarget(ids, null, delta, wrap)).toBeNull()
    }
  })
})

describe('focusedAfterChange (RSD-18, RSD-24)', () => {
  const ids = ['a', 'b', 'c']

  it('starts on the first section', () => {
    expect(focusedAfterChange([], ids, null)).toBe('a')
    expect(focusedAfterChange([], ['a'], null)).toBe('a')
  })

  it('keeps the focused section, by id, when others are added, removed or reordered', () => {
    expect(focusedAfterChange(ids, ids, 'b')).toBe('b')
    expect(focusedAfterChange(ids, ['x', 'a', 'b', 'c'], 'b')).toBe('b')
    expect(focusedAfterChange(ids, ['b', 'c'], 'b')).toBe('b')
    expect(focusedAfterChange(ids, ['c', 'a', 'b'], 'b')).toBe('b')
  })

  it('moves to the section now at the index of a removed first or middle section', () => {
    expect(focusedAfterChange(ids, ['b', 'c'], 'a')).toBe('b')
    expect(focusedAfterChange(ids, ['a', 'c'], 'b')).toBe('c')
  })

  it('moves to the last section when there is none at the index', () => {
    expect(focusedAfterChange(ids, ['a', 'b'], 'c')).toBe('b')
    expect(focusedAfterChange(ids, ['a'], 'c')).toBe('a')
  })

  it('is null when all sections are removed', () => {
    expect(focusedAfterChange(ids, [], 'b')).toBeNull()
    expect(focusedAfterChange(['a'], [], 'a')).toBeNull()
    expect(focusedAfterChange([], [], null)).toBeNull()
  })

  it('falls back to the first section for an id that was never in the list', () => {
    expect(focusedAfterChange(ids, ids, 'x')).toBe('a')
  })
})

describe('focusedSection (RSD-28)', () => {
  const ids = ['a', 'b', 'c']

  it('is the owner’s section when that is in the list, whatever the deck had', () => {
    expect(focusedSection(ids, ids, 'a', 'c')).toBe('c')
    expect(focusedSection(ids, ['x', 'y'], 'c', 'y')).toBe('y')
    expect(focusedSection(ids, ['a', 'c'], 'b', 'a')).toBe('a')
  })

  it('follows the deck’s own rule without an owner’s section or for one not in the list', () => {
    for (const owner of [undefined, 'gone']) {
      expect(focusedSection([], ids, null, owner)).toBe('a')
      expect(focusedSection(ids, ids, 'b', owner)).toBe('b')
      expect(focusedSection(ids, ['a', 'c'], 'b', owner)).toBe('c')
      expect(focusedSection(ids, [], 'b', owner)).toBeNull()
    }
  })
})

describe('isReplaced (RSD-29)', () => {
  it('is true when no section is left of the old list', () => {
    expect(isReplaced(['a', 'b'], ['x', 'y'])).toBe(true)
    expect(isReplaced([], ['x'])).toBe(true)
  })

  it('is false while any section stays, and for an emptied list', () => {
    expect(isReplaced(['a', 'b'], ['x', 'b'])).toBe(false)
    expect(isReplaced(['a', 'b'], ['b', 'a'])).toBe(false)
    expect(isReplaced(['a', 'b'], [])).toBe(false)
    expect(isReplaced([], [])).toBe(false)
  })
})

describe('scrollDelta (RSD-14, RSD-15)', () => {
  it('is negative for scrollLeft and positive for scrollRight', () => {
    expect(scrollDelta('scrollLeft', 40)).toBe(-40)
    expect(scrollDelta('scrollRight', 40)).toBe(40)
  })

  it('has a default step of 40', () => {
    expect(SCROLL_STEP).toBe(40)
  })
})

describe('scrollMotion (RSD-14)', () => {
  const tap = (SCROLL_STEP / SCROLL_SPEED) * 1000

  it('moves at the scroll speed while the key is held', () => {
    expect(scrollMotion(0, null)).toEqual({ distance: 0, done: false })
    expect(scrollMotion(500, null)).toEqual({ distance: SCROLL_SPEED / 2, done: false })
    expect(scrollMotion(10000, null).done).toBe(false)
  })

  it('completes the step when released before it is reached', () => {
    const half = scrollMotion(tap / 2, tap / 4)
    expect(half.distance).toBeCloseTo(SCROLL_STEP / 2)
    expect(half.done).toBe(false)
    expect(scrollMotion(tap, 0)).toEqual({ distance: SCROLL_STEP, done: true })
    expect(scrollMotion(tap * 3, 0)).toEqual({ distance: SCROLL_STEP, done: true })
  })

  it('stops where it is when released beyond the step', () => {
    const released = tap * 4
    const at = scrollMotion(released, released)
    expect(at.distance).toBeCloseTo(SCROLL_STEP * 4)
    expect(at.done).toBe(true)
    expect(scrollMotion(released * 2, released).distance).toBeCloseTo(SCROLL_STEP * 4)
  })

  it('takes 100–150ms for a tap', () => {
    expect(tap).toBeGreaterThanOrEqual(100)
    expect(tap).toBeLessThanOrEqual(150)
  })
})
