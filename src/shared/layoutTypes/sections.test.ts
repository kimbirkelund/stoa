import { describe, it, expect } from 'vitest'
import { apply, findNode, initialLayout, ownerContext, type LayoutState } from '../layout'
import type { SectionsNode } from './sections'

// Unit tier (TDD): the rules of a `sections` node — what it keeps per child (RWB-21), sections per
// tab (RWB-7), adding (RWB-9, RWB-13, RWB-24) and removing (RWB-10) them, focusing, moving, resizing
// and pinning, and a child that is not one (RWB-26). They run through `apply`.
type Op = [node: string, op: string, args?: Record<string, unknown>]

const run = (state: LayoutState, ...ops: Op[]) =>
  ops.reduce((current, [node, op, args = {}]) => {
    const result = apply(current, { node, op, args }, ownerContext)
    if (!result.ok) throw new Error(JSON.stringify(result))
    return result.state
  }, state)

const INNER = 'tabs-1'
const DECK = 'sections-2'
const first = 'placeholder-3'
const second = 'placeholder-4'
const third = 'some-type-5'

const deck = (s: LayoutState, id = DECK) => findNode(s, id) as SectionsNode
const ids = (s: LayoutState, id = DECK) => deck(s, id).sections.map((x) => x.node.id)

const initial = initialLayout()
const three = run(initial, [DECK, 'add', { type: 'some-type', width: 480 }])

describe('add (RWB-9)', () => {
  it('appends a new section and focuses it', () => {
    expect(ids(three)).toEqual([first, second, third])
    expect(deck(three).focusedId).toBe(third)
  })

  it('gives a new section the given type and width (RWB-13)', () => {
    expect(deck(three).sections[2]).toEqual({
      title: 'Section 5',
      width: 480,
      pinned: false,
      node: { type: 'some-type', id: third }
    })
  })

  it('has no width for a section added without one', () => {
    const s = run(initial, [DECK, 'add', { type: 'some-type' }])
    expect(deck(s).sections[2].width).toBeNull()
  })

  it('uses a given id, also for the title (RWB-24)', () => {
    const s = run(initial, [DECK, 'add', { type: 'some-type', id: 'logs' }])
    expect(deck(s).sections[2]).toMatchObject({
      title: 'Section logs',
      node: { type: 'some-type', id: 'logs' }
    })
    expect(deck(s).focusedId).toBe('logs')
  })

  it.each(['tabs', 'sections'])('refuses the container type %s (RWB-20)', (type) => {
    const envelope = { node: DECK, op: 'add', args: { type } }
    expect(apply(initial, envelope, ownerContext)).toMatchObject({ ok: false, reason: 'refused' })
  })

  it('keeps sections per tab (RWB-7)', () => {
    const s = run(initial, [INNER, 'add'], ['sections-5', 'add', { type: 'some-type' }])
    expect(ids(s, 'sections-5')).toEqual(['some-type-6'])
    expect(deck(s)).toBe(deck(initial))
  })
})

describe('focus (RWB-7)', () => {
  it('records the focused section', () => {
    expect(deck(run(initial, [DECK, 'focus', { child: second }])).focusedId).toBe(second)
  })

  it('changes nothing for the focused section', () => {
    expect(run(initial, [DECK, 'focus', { child: first }])).toBe(initial)
  })
})

describe('focusPrevious and focusNext (RWB-32)', () => {
  const at = (child: string) => run(three, [DECK, 'focus', { child }])

  it('focus the section before and after the focused one', () => {
    expect(deck(run(at(second), [DECK, 'focusPrevious'])).focusedId).toBe(first)
    expect(deck(run(at(second), [DECK, 'focusNext'])).focusedId).toBe(third)
  })

  it('change nothing at the first and the last section', () => {
    const atFirst = at(first)
    expect(run(atFirst, [DECK, 'focusPrevious'])).toBe(atFirst)
    const atLast = at(third)
    expect(run(atLast, [DECK, 'focusNext'])).toBe(atLast)
  })

  it.each(['focusPrevious', 'focusNext'])('%s changes nothing in an empty deck', (op) => {
    const empty = run(
      initial,
      [DECK, 'remove', { child: first }],
      [DECK, 'remove', { child: second }]
    )
    expect(run(empty, [DECK, op])).toBe(empty)
  })
})

describe('resize and pin (RWB-7)', () => {
  it('change only the section they name', () => {
    const s = run(
      initial,
      [DECK, 'resize', { child: second, width: 500 }],
      [DECK, 'pin', { child: second, pinned: true }]
    )
    expect(deck(s).sections[1]).toMatchObject({ width: 500, pinned: true })
    expect(deck(s).sections[0]).toBe(deck(initial).sections[0])
    const t = run(s, [DECK, 'pin', { child: second, pinned: false }])
    expect(deck(t).sections[1]).toMatchObject({ width: 500, pinned: false })
  })
})

describe('resize and pin to the same value', () => {
  it('change nothing', () => {
    expect(run(initial, [DECK, 'resize', { child: first, width: 320 }])).toBe(initial)
    expect(run(initial, [DECK, 'pin', { child: first, pinned: false }])).toBe(initial)
  })
})

describe('move', () => {
  it.each([
    { child: first, index: 0 },
    { child: first, index: -1 },
    { child: second, index: 1 },
    { child: third, index: 9 }
  ])('changes nothing when $child is at $index already', ({ child, index }) => {
    expect(run(three, [DECK, 'move', { child, index }])).toBe(three)
  })

  it.each([
    { child: third, index: 0, order: [third, first, second] },
    { child: first, index: 1, order: [second, first, third] },
    { child: first, index: 9, order: [second, third, first] },
    { child: second, index: -1, order: [second, first, third] }
  ])('moves $child to $index and keeps the focused section', ({ child, index, order }) => {
    const s = run(three, [DECK, 'move', { child, index }])
    expect(ids(s)).toEqual(order)
    expect(deck(s).focusedId).toBe(third)
    expect(deck(s).sections.find((x) => x.node.id === third)).toBe(deck(three).sections[2])
  })
})

describe('remove (RWB-10)', () => {
  it('removes a section and keeps another focused one', () => {
    const s = run(initial, [DECK, 'remove', { child: second }])
    expect(ids(s)).toEqual([first])
    expect(deck(s).focusedId).toBe(first)
  })

  it('moves focus from a removed section to the next one, else the previous one', () => {
    const atSecond = run(three, [DECK, 'focus', { child: second }])
    expect(deck(run(atSecond, [DECK, 'remove', { child: second }])).focusedId).toBe(third)
    expect(deck(run(three, [DECK, 'remove', { child: third }])).focusedId).toBe(second)
  })

  it('leaves no focused section after the last one', () => {
    const s = run(initial, [DECK, 'remove', { child: first }], [DECK, 'remove', { child: second }])
    expect(deck(s)).toMatchObject({ sections: [], focusedId: null })
  })
})

describe('a child that is not one (RWB-26)', () => {
  const calls = [
    { op: 'focus', args: {} },
    { op: 'remove', args: {} },
    { op: 'move', args: { index: 0 } },
    { op: 'resize', args: { width: 500 } },
    { op: 'pin', args: { pinned: true } }
  ]
  // `sections-2` is in the tree, but is the deck itself.
  it.each(calls)('refuses $op', ({ op, args }) => {
    for (const child of ['nope', DECK]) {
      const envelope = { node: DECK, op, args: { ...args, child } }
      expect(apply(initial, envelope, ownerContext)).toEqual({
        ok: false,
        reason: 'refused',
        message: `"${child}" is not a section of "${DECK}".`
      })
    }
  })
})
