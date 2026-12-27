import { describe, it, expect } from 'vitest'
import {
  initialWorkbench,
  PLACEHOLDER_TYPE_ID,
  reduce,
  removedSectionIds,
  type WorkbenchAction,
  type WorkbenchState
} from './workbench'

// Unit tier (TDD): the pure workbench state rules — adding, closing, selecting and reordering tabs
// (RWB-2, RWB-3, RWB-5, RWB-6), sections per inner tab (RWB-7, RWB-9, RWB-10), their type (RWB-13), the
// initial state (RWB-11) and which sections left (RWB-18).
const run = (state: WorkbenchState, ...actions: WorkbenchAction[]) => actions.reduce(reduce, state)

const outer = (s: WorkbenchState) => s.outer.find((o) => o.id === s.selectedOuterId)
const inner = (s: WorkbenchState) => outer(s)?.inner.find((i) => i.id === outer(s)?.selectedInnerId)
const outerIds = (s: WorkbenchState) => s.outer.map((o) => o.id)
const innerIds = (s: WorkbenchState) => outer(s)!.inner.map((i) => i.id)
const sectionIds = (s: WorkbenchState) => inner(s)!.sections.map((x) => x.id)

const addOuter: WorkbenchAction = { type: 'add', level: 'outer' }
const addInner: WorkbenchAction = { type: 'add', level: 'inner' }
const addSection: WorkbenchAction = { type: 'addSection', sectionType: 'some-type', width: 480 }

const initial = initialWorkbench()
const [firstOuter] = outerIds(initial)
const [firstInner] = innerIds(initial)
const [firstSection, secondSection] = sectionIds(initial)
const empty = run(initial, { type: 'close', level: 'outer', id: firstOuter })

describe('initialWorkbench (RWB-11)', () => {
  it('has one selected outer tab with one selected inner tab holding two sections', () => {
    expect(initial.outer).toHaveLength(1)
    expect(outer(initial)!.inner).toHaveLength(1)
    expect(inner(initial)!.sections).toHaveLength(2)
    expect(inner(initial)!.focusedSectionId).toBe(firstSection)
    expect(outer(initial)!.label).toBe('Project 1')
    expect(inner(initial)!.label).toBe('Tab 2')
    expect(inner(initial)!.sections.map((x) => x.title)).toEqual(['Section 3', 'Section 4'])
    expect(inner(initial)!.sections.every((x) => !x.pinned && x.width > 0)).toBe(true)
  })

  it('holds placeholder sections only', () => {
    expect(inner(initial)!.sections.map((x) => x.type)).toEqual([
      PLACEHOLDER_TYPE_ID,
      PLACEHOLDER_TYPE_ID
    ])
  })
})

describe('select (RWB-5)', () => {
  it('selects an outer tab', () => {
    const s = run(initial, addOuter, { type: 'select', level: 'outer', id: firstOuter })
    expect(s.selectedOuterId).toBe(firstOuter)
  })

  it('selects an inner tab of the selected outer tab', () => {
    const s = run(initial, addInner, { type: 'select', level: 'inner', id: firstInner })
    expect(outer(s)!.selectedInnerId).toBe(firstInner)
  })

  it('remembers the inner selection per outer tab', () => {
    const a = run(initial, addInner)
    const b = run(a, addOuter, addInner)
    const back = run(b, { type: 'select', level: 'outer', id: firstOuter })
    expect(inner(back)!.id).toBe(inner(a)!.id)
    const forth = run(back, { type: 'select', level: 'outer', id: b.selectedOuterId! })
    expect(inner(forth)!.id).toBe(inner(b)!.id)
  })

  it('ignores an unknown id', () => {
    expect(run(initial, { type: 'select', level: 'outer', id: 'nope' })).toBe(initial)
    expect(run(initial, { type: 'select', level: 'inner', id: 'nope' })).toBe(initial)
  })
})

describe('add (RWB-2)', () => {
  it('appends and selects an outer tab holding one selected, empty inner tab', () => {
    const s = run(initial, addOuter)
    expect(outerIds(s)).toEqual([firstOuter, s.selectedOuterId])
    expect(outer(s)!.inner).toHaveLength(1)
    expect(inner(s)!.sections).toEqual([])
    expect(inner(s)!.focusedSectionId).toBeNull()
    expect(outer(s)!.label).toBe('Project 5')
    expect(inner(s)!.label).toBe('Tab 6')
  })

  it('appends and selects an empty inner tab', () => {
    const s = run(initial, addInner)
    expect(innerIds(s)).toEqual([firstInner, inner(s)!.id])
    expect(inner(s)!.label).toBe('Tab 5')
    expect(inner(s)!.sections).toEqual([])
    expect(inner(s)!.focusedSectionId).toBeNull()
  })

  it('adds no inner tab without a selected outer tab', () => {
    expect(run(empty, addInner)).toBe(empty)
  })

  it('adds and selects an outer tab after the last one was closed', () => {
    const s = run(empty, addOuter)
    expect(outerIds(s)).toEqual([s.selectedOuterId])
    expect(inner(s)).toBeDefined()
  })

  it('adds and selects an inner tab after the last one was closed', () => {
    const s = run(initial, { type: 'close', level: 'inner', id: firstInner }, addInner)
    expect(innerIds(s)).toEqual([outer(s)!.selectedInnerId])
  })
})

describe('close (RWB-3)', () => {
  const three = run(initial, addOuter, addOuter)
  const [a, b, c] = outerIds(three)
  const threeInner = run(initial, addInner, addInner)
  const [x, y, z] = innerIds(threeInner)

  it('moves the selection to the next tab, else the previous one', () => {
    const atB = run(three, { type: 'select', level: 'outer', id: b })
    expect(run(atB, { type: 'close', level: 'outer', id: b }).selectedOuterId).toBe(c)
    expect(run(three, { type: 'close', level: 'outer', id: c }).selectedOuterId).toBe(b)
    const atY = run(threeInner, { type: 'select', level: 'inner', id: y })
    expect(outer(run(atY, { type: 'close', level: 'inner', id: y }))!.selectedInnerId).toBe(z)
    expect(outer(run(threeInner, { type: 'close', level: 'inner', id: z }))!.selectedInnerId).toBe(
      y
    )
  })

  it('keeps the selection when the closed tab is not selected', () => {
    const s = run(three, { type: 'close', level: 'outer', id: a })
    expect(outerIds(s)).toEqual([b, c])
    expect(s.selectedOuterId).toBe(c)
    const t = run(threeInner, { type: 'close', level: 'inner', id: x })
    expect(innerIds(t)).toEqual([y, z])
    expect(outer(t)!.selectedInnerId).toBe(z)
  })

  it('leaves no selection after the last tab', () => {
    expect(empty.outer).toEqual([])
    expect(empty.selectedOuterId).toBeNull()
    const s = run(initial, { type: 'close', level: 'inner', id: firstInner })
    expect(outer(s)!.inner).toEqual([])
    expect(outer(s)!.selectedInnerId).toBeNull()
  })

  it('ignores an unknown id', () => {
    expect(run(initial, { type: 'close', level: 'outer', id: 'nope' })).toBe(initial)
    expect(run(initial, { type: 'close', level: 'inner', id: 'nope' })).toBe(initial)
  })
})

describe('reorder (RWB-6)', () => {
  it('moves an outer tab and keeps the selection', () => {
    const two = run(initial, addOuter)
    const [a, b] = outerIds(two)
    const s = run(two, { type: 'reorder', level: 'outer', id: b, toIndex: 0 })
    expect(outerIds(s)).toEqual([b, a])
    expect(s.selectedOuterId).toBe(b)
  })

  it('moves an inner tab and keeps the selection', () => {
    const two = run(initial, addInner)
    const [a, b] = innerIds(two)
    const s = run(two, { type: 'reorder', level: 'inner', id: a, toIndex: 1 })
    expect(innerIds(s)).toEqual([b, a])
    expect(outer(s)!.selectedInnerId).toBe(b)
  })

  it('ignores an unknown id', () => {
    expect(run(initial, { type: 'reorder', level: 'outer', id: 'nope', toIndex: 0 })).toBe(initial)
    expect(run(initial, { type: 'reorder', level: 'inner', id: 'nope', toIndex: 0 })).toBe(initial)
  })
})

describe('sections (RWB-7, RWB-9, RWB-10)', () => {
  it('appends a new section and focuses it', () => {
    const s = run(initial, addSection)
    const added = sectionIds(s)[2]
    expect(sectionIds(s)).toEqual([firstSection, secondSection, added])
    expect(inner(s)!.focusedSectionId).toBe(added)
    expect(inner(s)!.sections[2].title).toBe('Section 5')
  })

  it('gives a new section the given type and width (RWB-9, RWB-13)', () => {
    const s = run(initial, addSection)
    expect(inner(s)!.sections[2]).toMatchObject({ type: 'some-type', width: 480, pinned: false })
  })

  it('keeps sections per inner tab', () => {
    const s = run(initial, addInner, addSection, { type: 'select', level: 'inner', id: firstInner })
    expect(sectionIds(s)).toEqual([firstSection, secondSection])
    expect(inner(s)!.focusedSectionId).toBe(firstSection)
  })

  it('resizes and pins a section', () => {
    const s = run(
      initial,
      { type: 'resizeSection', id: secondSection, width: 500 },
      { type: 'pinSection', id: secondSection, pinned: true }
    )
    expect(inner(s)!.sections[1]).toMatchObject({ width: 500, pinned: true })
    expect(inner(s)!.sections[0]).toBe(inner(initial)!.sections[0])
    const t = run(s, { type: 'pinSection', id: secondSection, pinned: false })
    expect(inner(t)!.sections[1].pinned).toBe(false)
  })

  it('records the focused section, also one that is not in the list', () => {
    const s = run(initial, { type: 'focusSection', id: secondSection })
    expect(inner(s)!.focusedSectionId).toBe(secondSection)
    const t = run(s, { type: 'focusSection', id: 'elsewhere' })
    expect(inner(t)!.focusedSectionId).toBe('elsewhere')
  })

  it('removes a section and keeps another focused one', () => {
    const s = run(initial, { type: 'removeSection', id: secondSection })
    expect(sectionIds(s)).toEqual([firstSection])
    expect(inner(s)!.focusedSectionId).toBe(firstSection)
  })

  it('moves focus from a removed section to the next one, else the previous one', () => {
    const three = run(initial, addSection)
    const third = sectionIds(three)[2]
    const atSecond = run(three, { type: 'focusSection', id: secondSection })
    const s = run(atSecond, { type: 'removeSection', id: secondSection })
    expect(inner(s)!.focusedSectionId).toBe(third)
    const t = run(three, { type: 'removeSection', id: third })
    expect(inner(t)!.focusedSectionId).toBe(secondSection)
  })

  it('leaves no focused section after the last one', () => {
    const s = run(
      initial,
      { type: 'removeSection', id: firstSection },
      { type: 'removeSection', id: secondSection }
    )
    expect(inner(s)!.sections).toEqual([])
    expect(inner(s)!.focusedSectionId).toBeNull()
  })

  it('ignores an unknown section id', () => {
    expect(run(initial, { type: 'removeSection', id: 'nope' })).toBe(initial)
    expect(run(initial, { type: 'resizeSection', id: 'nope', width: 500 })).toBe(initial)
    expect(run(initial, { type: 'pinSection', id: 'nope', pinned: true })).toBe(initial)
  })

  it.each<WorkbenchAction>([
    addSection,
    { type: 'removeSection', id: firstSection },
    { type: 'resizeSection', id: firstSection, width: 500 },
    { type: 'pinSection', id: firstSection, pinned: true },
    { type: 'focusSection', id: firstSection }
  ])('does nothing on $type without an inner tab', (action) => {
    const noInner = run(initial, { type: 'close', level: 'inner', id: firstInner })
    expect(run(noInner, action)).toBe(noInner)
    expect(run(empty, action)).toBe(empty)
  })
})

describe('removedSectionIds (RWB-18)', () => {
  // The first inner tab holds two sections, a second one holds `other`, a second outer tab `last`.
  const twoInner = run(initial, addInner, addSection)
  const [other] = sectionIds(twoInner)
  const full = run(twoInner, addOuter, addSection)
  const [last] = sectionIds(full)
  const after = (...actions: WorkbenchAction[]) => removedSectionIds(full, run(full, ...actions))

  it('names a removed section', () => {
    expect(after({ type: 'removeSection', id: last })).toEqual([last])
  })

  it('names the sections of a closed inner tab', () => {
    const close: WorkbenchAction = { type: 'close', level: 'inner', id: firstInner }
    expect(removedSectionIds(twoInner, run(twoInner, close))).toEqual([firstSection, secondSection])
  })

  it('names the sections of every inner tab of a closed outer tab', () => {
    expect(after({ type: 'close', level: 'outer', id: firstOuter })).toEqual([
      firstSection,
      secondSection,
      other
    ])
  })

  it('names none when sections are only added, changed, moved or hidden', () => {
    expect(
      after(
        addSection,
        { type: 'resizeSection', id: last, width: 500 },
        { type: 'reorder', level: 'outer', id: firstOuter, toIndex: 1 },
        { type: 'select', level: 'outer', id: firstOuter },
        addInner
      )
    ).toEqual([])
    expect(removedSectionIds(full, full)).toEqual([])
  })
})

describe('reduce', () => {
  it('never repeats an id, also after closing and removing', () => {
    let state = initial
    const seen: string[] = [firstOuter, firstInner, firstSection, secondSection]
    for (let round = 0; round < 3; round++) {
      state = run(state, addOuter)
      seen.push(outer(state)!.id, inner(state)!.id)
      state = run(state, addInner)
      seen.push(inner(state)!.id)
      state = run(state, addSection)
      seen.push(sectionIds(state)[0])
      state = run(
        state,
        { type: 'removeSection', id: sectionIds(state)[0] },
        { type: 'close', level: 'outer', id: state.selectedOuterId! }
      )
    }
    expect(new Set(seen).size).toBe(seen.length)
  })

  it('does not mutate its input', () => {
    const state = initialWorkbench()
    const copy = structuredClone(state)
    run(
      state,
      addSection,
      { type: 'pinSection', id: firstSection, pinned: true },
      { type: 'removeSection', id: secondSection },
      addInner,
      addOuter,
      { type: 'reorder', level: 'outer', id: firstOuter, toIndex: 1 },
      { type: 'close', level: 'outer', id: firstOuter }
    )
    expect(state).toEqual(copy)
  })
})
