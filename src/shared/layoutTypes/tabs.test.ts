import { describe, it, expect } from 'vitest'
import { apply, findNode, initialLayout, ownerContext, type LayoutState } from '../layout'
import type { SectionsNode } from './sections'
import type { TabsNode } from './tabs'

// Unit tier (TDD): the rules of a `tabs` node — what it keeps per child (RWB-21), adding, closing,
// selecting and moving tabs (RWB-2, RWB-3, RWB-5, RWB-6), renaming, a given id (RWB-24) and a child
// that is not one (RWB-26). They run through `apply`, on both rows of the initial layout.
type Op = [node: string, op: string, args?: Record<string, unknown>]

const run = (state: LayoutState, ...ops: Op[]) =>
  ops.reduce((current, [node, op, args = {}]) => {
    const result = apply(current, { node, op, args }, ownerContext)
    if (!result.ok) throw new Error(JSON.stringify(result))
    return result.state
  }, state)

const tabs = (s: LayoutState, id: string) => findNode(s, id) as TabsNode
const ids = (s: LayoutState, id: string) => tabs(s, id).tabs.map((t) => t.node.id)
const titles = (s: LayoutState, id: string) => tabs(s, id).tabs.map((t) => t.title)
const selected = (s: LayoutState, id: string) => tabs(s, id).selectedId

const initial = initialLayout()
const OUTER = 'tabs-0'
const INNER = 'tabs-1'
const DECK = 'sections-2'
const rows = [
  { row: 'first', id: OUTER, only: INNER },
  { row: 'second', id: INNER, only: DECK }
]

describe('select (RWB-5)', () => {
  it.each(rows)('selects a tab of the $row row', ({ id, only }) => {
    const added = run(initial, [id, 'add'])
    expect(selected(added, id)).not.toBe(only)
    expect(selected(run(added, [id, 'select', { child: only }]), id)).toBe(only)
  })

  it('remembers the selection of each second row', () => {
    const a = run(initial, [INNER, 'add'], [OUTER, 'add'])
    const other = selected(a, OUTER)!
    const b = run(a, [other, 'add'])
    const back = run(b, [OUTER, 'select', { child: INNER }])
    expect(selected(back, INNER)).toBe(selected(a, INNER))
    const forth = run(back, [OUTER, 'select', { child: other }])
    expect(selected(forth, other)).toBe(selected(b, other))
  })

  it('changes nothing for the selected tab', () => {
    expect(run(initial, [OUTER, 'select', { child: INNER }])).toBe(initial)
  })
})

describe('selectPrevious and selectNext (RWB-32)', () => {
  describe.each(rows)('on the $row row', ({ id }) => {
    const three = run(initial, [id, 'add'], [id, 'add'])
    const [a, b, c] = ids(three, id)
    const at = (child: string) => run(three, [id, 'select', { child }])

    it('select the tab before and after the selected one', () => {
      expect(selected(run(at(b), [id, 'selectPrevious']), id)).toBe(a)
      expect(selected(run(at(b), [id, 'selectNext']), id)).toBe(c)
    })

    it('change nothing at the first and the last tab', () => {
      const first = at(a)
      expect(run(first, [id, 'selectPrevious'])).toBe(first)
      const last = at(c)
      expect(run(last, [id, 'selectNext'])).toBe(last)
    })

    it.each(['selectPrevious', 'selectNext'])('%s changes nothing in an empty row', (op) => {
      const empty = run(
        three,
        [id, 'close', { child: a }],
        [id, 'close', { child: b }],
        [id, 'close', { child: c }]
      )
      expect(run(empty, [id, op])).toBe(empty)
    })
  })
})

describe('add (RWB-2)', () => {
  it('appends and selects a tab of the first row holding one selected, empty tab', () => {
    const s = run(initial, [OUTER, 'add'])
    expect(ids(s, OUTER)).toEqual([INNER, 'tabs-5'])
    expect(titles(s, OUTER)).toEqual(['Project 1', 'Project 5'])
    expect(selected(s, OUTER)).toBe('tabs-5')
    expect(ids(s, 'tabs-5')).toEqual(['sections-6'])
    expect(titles(s, 'tabs-5')).toEqual(['Tab 6'])
    expect(selected(s, 'tabs-5')).toBe('sections-6')
    expect(findNode(s, 'sections-6')).toEqual({
      type: 'sections',
      id: 'sections-6',
      sections: [],
      focusedId: null
    } satisfies SectionsNode)
    expect(s.nextId).toBe(7)
  })

  it('appends and selects an empty tab of the second row', () => {
    const s = run(initial, [INNER, 'add'])
    expect(ids(s, INNER)).toEqual([DECK, 'sections-5'])
    expect(titles(s, INNER)).toEqual(['Tab 2', 'Tab 5'])
    expect(selected(s, INNER)).toBe('sections-5')
    expect(findNode(s, 'sections-5')).toMatchObject({ sections: [], focusedId: null })
    expect(s.nextId).toBe(6)
  })

  it('makes a second row that adds tabs as the initial one does', () => {
    const s = run(initial, [OUTER, 'add'], ['tabs-5', 'add'])
    expect(ids(s, 'tabs-5')).toEqual(['sections-6', 'sections-7'])
    expect(titles(s, 'tabs-5')).toEqual(['Tab 6', 'Tab 7'])
  })

  it.each(rows)('adds and selects a tab of the $row row after the last was closed', (r) => {
    const s = run(initial, [r.id, 'close', { child: r.only }], [r.id, 'add'])
    expect(ids(s, r.id)).toEqual([selected(s, r.id)])
  })

  it.each(rows)('uses a given title and id on the $row row (RWB-24)', ({ id, only }) => {
    const s = run(initial, [id, 'add', { title: 'Logs', id: 'logs' }])
    expect(ids(s, id)).toEqual([only, 'logs'])
    expect(titles(s, id)[1]).toBe('Logs')
    expect(selected(s, id)).toBe('logs')
  })

  it('makes the title from a given id', () => {
    expect(titles(run(initial, [INNER, 'add', { id: 'logs' }]), INNER)[1]).toBe('Tab logs')
  })
})

describe('close (RWB-3)', () => {
  describe.each(rows)('on the $row row', ({ id }) => {
    const three = run(initial, [id, 'add'], [id, 'add'])
    const [a, b, c] = ids(three, id)

    it('moves the selection to the next tab, else the previous one', () => {
      const atB = run(three, [id, 'select', { child: b }])
      expect(selected(run(atB, [id, 'close', { child: b }]), id)).toBe(c)
      expect(selected(run(three, [id, 'close', { child: c }]), id)).toBe(b)
    })

    it('keeps the selection when the closed tab is not selected', () => {
      const s = run(three, [id, 'close', { child: a }])
      expect(ids(s, id)).toEqual([b, c])
      expect(selected(s, id)).toBe(c)
    })

    it('leaves no selection after the last tab', () => {
      const s = run(
        three,
        [id, 'close', { child: a }],
        [id, 'close', { child: b }],
        [id, 'close', { child: c }]
      )
      expect(ids(s, id)).toEqual([])
      expect(selected(s, id)).toBeNull()
    })
  })
})

describe('move (RWB-6)', () => {
  describe.each(rows)('on the $row row', ({ id }) => {
    const three = run(initial, [id, 'add'], [id, 'add'])
    const [a, b, c] = ids(three, id)

    it.each([
      { child: c, index: 0, order: [c, a, b] },
      { child: a, index: 1, order: [b, a, c] },
      { child: a, index: 2, order: [b, c, a] },
      { child: a, index: 9, order: [b, c, a] },
      { child: b, index: -1, order: [b, a, c] }
    ])('moves $child to $index and keeps the selection', ({ child, index, order }) => {
      const s = run(three, [id, 'move', { child, index }])
      expect(ids(s, id)).toEqual(order)
      expect(selected(s, id)).toBe(c)
    })

    it.each([
      { child: a, index: 0 },
      { child: a, index: -1 },
      { child: b, index: 1 },
      { child: c, index: 9 }
    ])('changes nothing when $child is at $index already', ({ child, index }) => {
      expect(run(three, [id, 'move', { child, index }])).toBe(three)
    })
  })
})

describe('rename (RWB-21)', () => {
  it('changes nothing for the same title', () => {
    expect(run(initial, [OUTER, 'rename', { child: INNER, title: 'Project 1' }])).toBe(initial)
  })

  it.each(rows)('changes only the title of a tab of the $row row', ({ id, only }) => {
    const s = run(initial, [id, 'add'], [id, 'rename', { child: only, title: 'Logs' }])
    expect(titles(s, id)[0]).toBe('Logs')
    expect(titles(s, id)[1]).toBe(titles(run(initial, [id, 'add']), id)[1])
    expect(findNode(s, only)).toEqual(findNode(initial, only))
  })
})

describe('a child that is not one (RWB-26)', () => {
  const calls = [
    { op: 'select', args: {} },
    { op: 'close', args: {} },
    { op: 'move', args: { index: 0 } },
    { op: 'rename', args: { title: 'x' } }
  ]
  // `sections-2` is in the tree, but as a child of another node.
  it.each(calls)('refuses $op', ({ op, args }) => {
    for (const child of ['nope', DECK, OUTER]) {
      const envelope = { node: OUTER, op, args: { ...args, child } }
      expect(apply(initial, envelope, ownerContext)).toEqual({
        ok: false,
        reason: 'refused',
        message: `"${child}" is not a tab of "${OUTER}".`
      })
    }
  })
})
