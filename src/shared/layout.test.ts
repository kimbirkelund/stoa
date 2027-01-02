import { describe, it, expect } from 'vitest'
import {
  apply,
  findNode,
  initialLayout,
  mirrorContext,
  ownerContext,
  PLACEHOLDER_TYPE_ID,
  reconcile,
  removedSectionIds,
  type Envelope,
  type LayoutState
} from './layout'
import type { SectionsNode } from './layoutTypes/sections'
import type { TabsNode } from './layoutTypes/tabs'

// Unit tier (TDD): the layout as a tree (RWB-20) — the initial one (RWB-11), ids (RWB-23, RWB-24),
// operations on any node (RWB-25) and refused ones (RWB-26), a section's type (RWB-13), which sections
// left (RWB-18), and the window's mirror (RWB-27, RWB-28). The rules of each container are in the
// tests of its layout type.
const op = (node: string, name: string, args: Record<string, unknown> = {}): Envelope => ({
  node,
  op: name,
  args
})

const run = (state: LayoutState, ...envelopes: Envelope[]) =>
  envelopes.reduce((current, envelope) => {
    const result = apply(current, envelope, ownerContext)
    if (!result.ok) throw new Error(JSON.stringify(result))
    return result.state
  }, state)

const OUTER = 'tabs-0'
const INNER = 'tabs-1'
const DECK = 'sections-2'
const first = 'placeholder-3'
const second = 'placeholder-4'

const tabs = (s: LayoutState, id: string) => findNode(s, id) as TabsNode
const deck = (s: LayoutState, id = DECK) => findNode(s, id) as SectionsNode
const refused = { ok: false, reason: 'refused', message: expect.any(String) as string }

const initial = initialLayout()

describe('initialLayout (RWB-11)', () => {
  it('has one selected tab in each row and a deck with two sections', () => {
    const outer = initial.root as TabsNode
    expect(outer.tabs.map((t) => t.title)).toEqual(['Project 1'])
    expect(outer.selectedId).toBe(outer.tabs[0].node.id)
    const inner = outer.tabs[0].node as TabsNode
    expect(inner.tabs.map((t) => t.title)).toEqual(['Tab 2'])
    expect(inner.selectedId).toBe(inner.tabs[0].node.id)
    const { sections, focusedId } = inner.tabs[0].node as SectionsNode
    expect(sections.map((s) => s.title)).toEqual(['Section 3', 'Section 4'])
    expect(focusedId).toBe(sections[0].node.id)
    expect(sections.every((s) => !s.pinned && s.width === 320)).toBe(true)
  })

  it('holds placeholder sections only, with nothing but a type and an id (RWB-13, RWB-20)', () => {
    expect(deck(initial).sections.map((s) => s.node)).toEqual([
      { type: PLACEHOLDER_TYPE_ID, id: first },
      { type: PLACEHOLDER_TYPE_ID, id: second }
    ])
  })

  it('is the same on every start, also in its ids (RWB-23)', () => {
    expect(initialLayout()).toEqual(initial)
  })

  it('is JSON', () => {
    expect(JSON.parse(JSON.stringify(initial))).toEqual(initial)
  })
})

describe('findNode (RWB-20)', () => {
  it.each([OUTER, INNER, DECK, second])('finds %s', (id) => {
    expect(findNode(initial, id)?.id).toBe(id)
  })

  it('finds nothing for an unknown id', () => {
    expect(findNode(initial, 'nope')).toBeUndefined()
  })
})

describe('apply on any node (RWB-25)', () => {
  it('acts on a node that is not selected', () => {
    const away = run(initial, op(INNER, 'add'), op(OUTER, 'add'))
    const s = run(
      away,
      op(DECK, 'resize', { child: second, width: 500 }),
      op(DECK, 'add', { type: 'some-type' }),
      op(INNER, 'rename', { child: DECK, title: 'Logs' })
    )
    expect(deck(s).sections.map((x) => x.width)).toEqual([320, 500, null])
    expect(tabs(s, INNER).tabs[0].title).toBe('Logs')
    expect(tabs(s, OUTER).selectedId).toBe(tabs(away, OUTER).selectedId)
    expect(tabs(s, INNER).selectedId).toBe(tabs(away, INNER).selectedId)
  })

  it('leaves the other branches of the tree as they are', () => {
    const two = run(initial, op(OUTER, 'add'))
    const s = run(two, op('tabs-5', 'add'))
    expect(findNode(s, INNER)).toBe(findNode(two, INNER))
  })

  it('does not mutate its input', () => {
    const state = initialLayout()
    const copy = structuredClone(state)
    run(
      state,
      op(DECK, 'add', { type: 'some-type' }),
      op(DECK, 'pin', { child: first, pinned: true }),
      op(DECK, 'move', { child: first, index: 1 }),
      op(DECK, 'remove', { child: second }),
      op(INNER, 'add'),
      op(OUTER, 'add'),
      op(OUTER, 'move', { child: INNER, index: 1 }),
      op(OUTER, 'rename', { child: INNER, title: 'x' }),
      op(OUTER, 'close', { child: INNER })
    )
    expect(state).toEqual(copy)
  })
})

describe('a refused operation (RWB-26)', () => {
  it.each([
    ['a node that does not exist', op('nope', 'add')],
    ['an operation the type does not define', op(OUTER, 'focus', { child: INNER })],
    ['an operation named as a built-in property', op(OUTER, 'toString')],
    ['any operation on a section', op(first, 'remove', { child: first })],
    ['a missing argument', op(OUTER, 'select')],
    ['an argument of the wrong type', op(DECK, 'resize', { child: first, width: '500' })],
    ['an argument that is not declared', op(OUTER, 'add', { index: 0 })]
  ])('is one with %s', (_case, envelope) => {
    expect(apply(initial, envelope, ownerContext)).toEqual(refused)
    expect(apply(initial, envelope, mirrorContext)).toEqual(refused)
  })

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['a string', 'add'],
    ['an empty object', {}],
    ['one without a node', { op: 'add', args: {} }],
    ['one without an operation', { node: OUTER, args: {} }],
    ['one whose node is not a string', { node: 0, op: 'add', args: {} }],
    ['one whose operation is not a string', { node: OUTER, op: ['add'], args: {} }],
    ['one without arguments', { node: OUTER, op: 'add' }]
  ])('is an envelope that is not valid: %s', (_case, envelope) => {
    expect(apply(initial, envelope as Envelope, ownerContext)).toEqual(refused)
  })

  it('is one on a node that is gone', () => {
    const closed = run(initial, op(INNER, 'close', { child: DECK }))
    for (const envelope of [
      op(DECK, 'add', { type: 'some-type' }),
      op(DECK, 'remove', { child: first }),
      op(DECK, 'resize', { child: first, width: 500 }),
      op(DECK, 'pin', { child: first, pinned: true }),
      op(DECK, 'focus', { child: first })
    ]) {
      expect(apply(closed, envelope, ownerContext)).toEqual(refused)
    }
    const empty = run(initial, op(OUTER, 'close', { child: INNER }))
    expect(apply(empty, op(INNER, 'add'), ownerContext)).toEqual(refused)
  })
})

describe('given ids (RWB-24, RWB-26)', () => {
  const adds = [
    { row: 'the first row', add: (id: string) => op(OUTER, 'add', { id }) },
    { row: 'the second row', add: (id: string) => op(INNER, 'add', { id }) },
    { row: 'a deck', add: (id: string) => op(DECK, 'add', { type: 'some-type', id }) }
  ]

  describe.each(adds)('in $row', ({ add }) => {
    it.each(['a', 'Logs', 'my_logs-20', 'x-01', 'x-'])('accepts %s', (id) => {
      expect(findNode(run(initial, add(id)), id)?.id).toBe(id)
    })

    it.each(['', '1a', '-a', '_a', 'a b', 'a.b', 'é', 'a\n'])('refuses the malformed %j', (id) => {
      expect(apply(initial, add(id), ownerContext)).toEqual(refused)
    })

    it.each([OUTER, INNER, DECK, first])('refuses %s, which is in use', (id) => {
      expect(apply(initial, add(id), ownerContext)).toEqual(refused)
    })

    it('refuses an id whose node is gone, whether it was given or given out', () => {
      const state = run(
        initial,
        op(DECK, 'add', { type: 'some-type', id: 'logs' }),
        op(DECK, 'remove', { child: 'logs' }),
        op(DECK, 'remove', { child: first })
      )
      expect(apply(state, add('logs'), ownerContext)).toEqual(refused)
      expect(apply(state, add(first), ownerContext)).toEqual(refused)
    })

    it('refuses the ids of all nodes that were below a closed tab', () => {
      const state = run(
        initial,
        op(OUTER, 'add', { id: 'project' }),
        op('project', 'add', { id: 'deck' }),
        op('deck', 'add', { type: 'some-type', id: 'logs' }),
        op('deck', 'add', { type: 'some-type' }),
        op(OUTER, 'close', { child: 'project' })
      )
      for (const id of ['project', 'sections-5', 'deck', 'logs', 'some-type-6']) {
        expect(apply(state, add(id), ownerContext)).toEqual(refused)
      }
    })

    it('accepts an unused id with a number that the counter has passed', () => {
      expect(findNode(run(initial, add('logs-1')), 'logs-1')?.id).toBe('logs-1')
    })
  })
})

describe('ids that are given out (RWB-23)', () => {
  const section = op(DECK, 'add', { type: 'some-type' })
  const added = (s: LayoutState) => deck(s).sections.at(-1)!.node.id

  it('are the type and the number of the counter', () => {
    const s = run(initial, section, op(OUTER, 'add'))
    expect(added(s)).toBe('some-type-5')
    expect(tabs(s, OUTER).selectedId).toBe('tabs-6')
    expect(tabs(s, 'tabs-6').selectedId).toBe('sections-7')
    expect(s.nextId).toBe(8)
  })

  it('are never given out again, also after closing and removing', () => {
    let state = initial
    const seen = [OUTER, INNER, DECK, first, second]
    for (let round = 0; round < 3; round++) {
      state = run(state, op(OUTER, 'add'))
      const outer = tabs(state, OUTER).selectedId!
      seen.push(outer, tabs(state, outer).selectedId!)
      state = run(state, op(outer, 'add'))
      const inner = tabs(state, outer).selectedId!
      state = run(state, op(inner, 'add', { type: 'some-type' }))
      const child = deck(state, inner).focusedId!
      seen.push(inner, child)
      state = run(state, op(inner, 'remove', { child }), op(OUTER, 'close', { child: outer }))
    }
    expect(new Set(seen).size).toBe(seen.length)
  })

  it('never collide with a given id of the same form, also once its node is gone', () => {
    const given = run(initial, op(DECK, 'add', { type: 'some-type', id: 'some-type-6' }))
    expect(added(run(given, section, section))).toBe('some-type-7')
    const gone = run(given, op(DECK, 'remove', { child: 'some-type-6' }))
    expect(added(run(gone, section, section))).toBe('some-type-7')
  })

  it('skip one given in the same operation', () => {
    const s = run(initial, op(OUTER, 'add', { id: 'sections-5' }))
    expect(tabs(s, 'sections-5').selectedId).toBe('sections-6')
  })
})

describe('the id of an added node (RWB-33)', () => {
  const created = (envelope: Envelope) => {
    const result = apply(initial, envelope, ownerContext)
    if (!result.ok) throw new Error(JSON.stringify(result))
    return result.created
  }

  it.each([
    // The new tab holds a tab of its own, `sections-6`, which is not the one added to the node.
    { envelope: op(OUTER, 'add'), id: 'tabs-5' },
    { envelope: op(INNER, 'add'), id: 'sections-5' },
    { envelope: op(DECK, 'add', { type: 'some-type' }), id: 'some-type-5' },
    { envelope: op(OUTER, 'add', { id: 'logs' }), id: 'logs' },
    { envelope: op(DECK, 'add', { type: 'some-type', id: 'logs' }), id: 'logs' }
  ])('is $id for $envelope.op on $envelope.node with $envelope.args', ({ envelope, id }) => {
    expect(created(envelope)).toBe(id)
  })

  it.each([
    op(DECK, 'focus', { child: second }),
    op(DECK, 'focus', { child: first }),
    op(DECK, 'move', { child: first, index: 1 }),
    op(DECK, 'remove', { child: first })
  ])('is absent for $op with $args', (envelope) => {
    expect(created(envelope)).toBeUndefined()
  })
})

describe('removedSectionIds (RWB-18)', () => {
  // The first deck holds two sections, a second one in the same row `other`, and one in a second tab
  // of the first row `last`.
  const other = 'other-6'
  const last = 'last-9'
  const twoDecks = run(initial, op(INNER, 'add'), op('sections-5', 'add', { type: 'other' }))
  const full = run(twoDecks, op(OUTER, 'add'), op('sections-8', 'add', { type: 'last' }))
  const after = (...envelopes: Envelope[]) => removedSectionIds(full, run(full, ...envelopes))

  it('names a removed section', () => {
    expect(after(op('sections-8', 'remove', { child: last }))).toEqual([last])
  })

  it('names the sections of a closed tab of a second row', () => {
    expect(after(op(INNER, 'close', { child: DECK }))).toEqual([first, second])
  })

  it('names the sections of every deck in a closed tab of the first row', () => {
    expect(after(op(OUTER, 'close', { child: INNER }))).toEqual([first, second, other])
  })

  it('names none when sections are only added, changed, moved or hidden', () => {
    expect(
      after(
        op('sections-8', 'add', { type: 'some-type' }),
        op('sections-8', 'resize', { child: last, width: 500 }),
        op('sections-8', 'move', { child: last, index: 1 }),
        op(OUTER, 'move', { child: INNER, index: 1 }),
        op(OUTER, 'select', { child: INNER }),
        op(INNER, 'add')
      )
    ).toEqual([])
    expect(removedSectionIds(full, full)).toEqual([])
  })
})

describe('apply on a mirror (RWB-27)', () => {
  const notPredictable = { ok: false, reason: 'not-predictable' }

  it.each([
    op(OUTER, 'add'),
    op(INNER, 'add'),
    op(DECK, 'add', { type: 'some-type' }),
    // The tab gets the given id, but the one inside it needs a new one.
    op(OUTER, 'add', { id: 'logs' })
  ])('does not predict $op on $node with $args', (envelope) => {
    expect(apply(initial, envelope, mirrorContext)).toEqual(notPredictable)
  })

  it.each([
    op(INNER, 'add', { id: 'logs' }),
    op(DECK, 'add', { type: 'some-type', id: 'logs' }),
    op(DECK, 'focus', { child: second }),
    op(OUTER, 'close', { child: INNER })
  ])('predicts what the owner does for $op on $node with $args', (envelope) => {
    const result = apply(initial, envelope, mirrorContext)
    expect(result).toMatchObject({ ok: true, state: run(initial, envelope) })
    expect(result).toEqual(apply(initial, envelope, ownerContext))
  })
})

describe('reconcile (RWB-27, RWB-28)', () => {
  const focusFirst = op(DECK, 'focus', { child: first })
  const focusSecond = op(DECK, 'focus', { child: second })
  const resize = op(DECK, 'resize', { child: first, width: 500 })

  it("gives the backend's state when nothing is pending", () => {
    expect(reconcile(initial, [])).toEqual({ state: initial, pending: [] })
    expect(reconcile(initial, []).state).toBe(initial)
  })

  it('keeps a newer own change on a late echo of an older one', () => {
    const backend = run(initial, focusSecond)
    const { state, pending } = reconcile(backend, [focusFirst])
    expect(deck(state).focusedId).toBe(first)
    expect(pending).toEqual([focusFirst])
  })

  it('shows a change from outside between two own changes', () => {
    const backend = run(initial, focusSecond, op(INNER, 'rename', { child: DECK, title: 'Logs' }))
    const { state } = reconcile(backend, [resize])
    expect(tabs(state, INNER).tabs[0].title).toBe('Logs')
    expect(deck(state).focusedId).toBe(second)
    expect(deck(state).sections[0].width).toBe(500)
  })

  it('applies pending operations in order', () => {
    expect(deck(reconcile(initial, [focusSecond, focusFirst]).state).focusedId).toBe(first)
    expect(deck(reconcile(initial, [focusFirst, focusSecond]).state).focusedId).toBe(second)
  })

  it('applies a select that followed an add it could not predict', () => {
    const add = op(INNER, 'add')
    const select = op(INNER, 'select', { child: DECK })
    // Neither is acknowledged: the add has no effect yet, and stays pending.
    const before = reconcile(initial, [add, select])
    expect(before.state).toEqual(initial)
    expect(before.pending).toEqual([add, select])
    // The add is acknowledged, and selected the new tab; the later select still wins.
    const { state } = reconcile(run(initial, add), [select])
    expect(tabs(state, INNER).tabs).toHaveLength(2)
    expect(tabs(state, INNER).selectedId).toBe(DECK)
  })

  it('drops a pending operation on a node that is gone, and applies the rest', () => {
    const backend = run(initial, op(DECK, 'remove', { child: first }))
    const pinSecond = op(DECK, 'pin', { child: second, pinned: true })
    const { state, pending } = reconcile(backend, [resize, pinSecond])
    expect(pending).toEqual([pinSecond])
    expect(deck(state).sections).toMatchObject([{ pinned: true, node: { id: second } }])

    const closed = run(initial, op(INNER, 'close', { child: DECK }))
    expect(reconcile(closed, [resize])).toEqual({ state: closed, pending: [] })
  })

  it('returns pending operations as they were given, with what they carry besides', () => {
    const numbered = { ...focusSecond, seq: 7 }
    expect(reconcile(initial, [numbered]).pending[0]).toBe(numbered)
  })
})
