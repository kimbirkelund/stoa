import { describe, it, expect, vi } from 'vitest'
import type { Envelope, LayoutState } from '../shared/layout'
import { initialLayout, reconcile } from '../shared/layout'
import { LayoutStore } from './layout'

// Unit tier: the one layout of the process, shown by all its windows (RWB-22) and kept over a
// reload (RWB-29), with ids given out here (RWB-23), and what each window is told: every change
// (RWB-28), and which of its own operations were handled (RWB-27), refused ones too (RWB-26). Also
// operations that start in the backend, which answer their result (RWB-33).
const OUTER = 'tabs-0'
const INNER = 'tabs-1'
const add: Envelope = { node: INNER, op: 'add', args: {} }
const rename = (title: string): Envelope => ({
  node: OUTER,
  op: 'rename',
  args: { child: INNER, title }
})
const refused: Envelope = { node: 'nope', op: 'add', args: {} }

function setup() {
  const store = new LayoutStore()
  const a = vi.fn<(state: LayoutState, seq: number) => void>()
  const b = vi.fn<(state: LayoutState, seq: number) => void>()
  store.addWindow(1, a)
  store.addWindow(2, b)
  return { store, a, b }
}

describe('LayoutStore', () => {
  it('starts with the initial layout and tells no window', () => {
    const { store, a } = setup()
    expect(store.get()).toEqual(initialLayout())
    expect(a).not.toHaveBeenCalled()
  })

  it('applies an operation and tells every window (RWB-22, RWB-28)', () => {
    const { store, a, b } = setup()
    store.apply(1, rename('Logs'), 1)
    expect(store.get().root).toMatchObject({ tabs: [{ title: 'Logs' }] })
    expect(a.mock.calls).toEqual([[store.get(), 1]])
    expect(b.mock.calls).toEqual([[store.get(), 0]])
  })

  it('gives out ids (RWB-23)', () => {
    const { store } = setup()
    store.apply(1, add, 1)
    expect(store.get().usedIds).toContain('sections-5')
  })

  it('acknowledges to each window its own operations only (RWB-27)', () => {
    const { store, a, b } = setup()
    store.apply(1, rename('x'), 7)
    store.apply(2, rename('y'), 3)
    store.apply(1, rename('z'), 8)
    expect(a.mock.calls.map(([, seq]) => seq)).toEqual([7, 7, 8])
    expect(b.mock.calls.map(([, seq]) => seq)).toEqual([0, 3, 3])
  })

  it.each([
    ['is refused (RWB-26)', refused],
    ['changes nothing', rename('Project 1')],
    ['is malformed', null],
    ['has no arguments', { node: OUTER, op: 'select' }]
  ])('acknowledges an operation that %s, to its sender only', (_case, envelope) => {
    const { store, a, b } = setup()
    const before = store.get()
    store.apply(1, envelope, 4)
    expect(store.get()).toBe(before)
    expect(a.mock.calls).toEqual([[before, 4]])
    expect(b).not.toHaveBeenCalled()
  })

  it.each([undefined, null, '1', NaN, 1.5, 0, -1, Infinity])(
    'drops an operation with the sequence number %j',
    (seq) => {
      const { store, a } = setup()
      const error = vi.spyOn(console, 'error').mockImplementation(() => {})
      const before = store.get()
      store.apply(1, rename('Logs'), seq)
      expect(store.get()).toBe(before)
      expect(a).not.toHaveBeenCalled()
      expect(error).toHaveBeenCalledOnce()
      error.mockRestore()
    }
  )

  it('keeps the layout over a reload, but starts the numbering again (RWB-29)', () => {
    const { store, a } = setup()
    store.apply(1, rename('Logs'), 9)
    const before = store.get()
    store.pageLoaded(1)
    expect(store.get()).toBe(before)

    // An operation from elsewhere must not acknowledge one that the new page has just sent.
    store.apply(2, rename('Other'), 1)
    expect(a).toHaveBeenLastCalledWith(store.get(), 0)
    store.apply(1, rename('Own'), 1)
    expect(a).toHaveBeenLastCalledWith(store.get(), 1)
  })

  it('tells a window that is gone nothing, and keeps the layout without windows (RWB-22)', () => {
    const { store, a, b } = setup()
    store.apply(1, rename('Logs'), 1)
    const before = store.get()
    a.mockClear()
    b.mockClear()
    store.removeWindow(1)
    store.pageLoaded(1)
    store.apply(1, refused, 2)
    store.apply(2, rename('Other'), 1)
    expect(a).not.toHaveBeenCalled()
    expect(b).toHaveBeenCalledOnce()

    store.apply(2, rename('Logs'), 2)
    store.removeWindow(2)
    expect(store.get()).toEqual(before)
  })
})

describe('applyFromBackend', () => {
  it('applies an operation, tells every window and answers the result (RWB-28)', () => {
    const { store, a, b } = setup()
    const result = store.applyFromBackend(rename('Logs'))
    expect(store.get().root).toMatchObject({ tabs: [{ title: 'Logs' }] })
    expect(result).toEqual({ ok: true, state: store.get() })
    expect(a.mock.calls).toEqual([[store.get(), 0]])
    expect(b.mock.calls).toEqual([[store.get(), 0]])
  })

  it('answers the id of an added node (RWB-33)', () => {
    const { store } = setup()
    expect(store.applyFromBackend(add)).toMatchObject({ ok: true, created: 'sections-5' })
    expect(store.get().usedIds).toContain('sections-5')
  })

  it('answers a refusal, and tells no window (RWB-26)', () => {
    const { store, a, b } = setup()
    const before = store.get()
    expect(store.applyFromBackend(refused)).toEqual({
      ok: false,
      reason: 'refused',
      message: 'There is no node "nope".'
    })
    expect(store.get()).toBe(before)
    expect(a).not.toHaveBeenCalled()
    expect(b).not.toHaveBeenCalled()
  })

  it('tells no window of an operation that changes nothing', () => {
    const { store, a } = setup()
    const before = store.get()
    expect(store.applyFromBackend(rename('Project 1'))).toEqual({ ok: true, state: before })
    expect(a).not.toHaveBeenCalled()
  })

  it('acknowledges no pending operation of a window (RWB-27)', () => {
    const { store, a, b } = setup()
    store.apply(1, rename('x'), 4)
    store.apply(2, rename('y'), 2)
    // Window 1 has sent this one, and the backend has not handled it yet.
    const pending = rename('Own')
    store.applyFromBackend(add)
    expect(a).toHaveBeenLastCalledWith(store.get(), 4)
    expect(b).toHaveBeenLastCalledWith(store.get(), 2)

    const shown = reconcile(a.mock.lastCall![0], [pending])
    expect(shown.pending).toEqual([pending])
    expect(shown.state.root).toMatchObject({
      tabs: [{ title: 'Own', node: { selectedId: 'sections-5' } }]
    })
    store.apply(1, pending, 5)
    expect(a).toHaveBeenLastCalledWith(shown.state, 5)
  })
})
