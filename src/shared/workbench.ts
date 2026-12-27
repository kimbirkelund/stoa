// Pure state rules of the workbench: adding, closing, selecting and reordering tabs (RWB-2, RWB-3,
// RWB-5, RWB-6) and the sections of each inner tab (RWB-7, RWB-9, RWB-10) with their type (RWB-13).
// The add section and the sections' content are not state. Unit-tested in workbench.test.ts; no DOM, no React.
import { moveItem, selectionAfterClose, type Level } from './tabs'

export interface WbSection {
  id: string
  /** The id of the section's type; its meaning is not known here (RWB-13). */
  type: string
  title: string
  width: number
  pinned: boolean
}

export interface WbInner {
  id: string
  label: string
  sections: WbSection[]
  focusedSectionId: string | null
}

export interface WbOuter {
  id: string
  label: string
  inner: WbInner[]
  selectedInnerId: string | null
}

export interface WorkbenchState {
  outer: WbOuter[]
  selectedOuterId: string | null
  /** The number of the next tab or section, in its id and its label. */
  nextId: number
}

export type WorkbenchAction =
  | { type: 'select'; level: Level; id: string }
  | { type: 'add'; level: Level }
  | { type: 'close'; level: Level; id: string }
  | { type: 'reorder'; level: Level; id: string; toIndex: number }
  | { type: 'addSection'; sectionType: string; width: number }
  | { type: 'removeSection'; id: string }
  | { type: 'resizeSection'; id: string; width: number }
  | { type: 'pinSection'; id: string; pinned: boolean }
  | { type: 'focusSection'; id: string }

/** The type of the initial sections (RWB-11), and their width. */
export const PLACEHOLDER_TYPE_ID = 'placeholder'
export const PLACEHOLDER_WIDTH = 320

const section = (n: number, type: string, width: number): WbSection => ({
  id: `section-${n}`,
  type,
  title: `Section ${n}`,
  width,
  pinned: false
})

const innerTab = (n: number, sections: WbSection[] = []): WbInner => ({
  id: `inner-${n}`,
  label: `Tab ${n}`,
  sections,
  focusedSectionId: sections[0]?.id ?? null
})

const outerTab = (n: number, inner: WbInner): WbOuter => ({
  id: `outer-${n}`,
  label: `Project ${n}`,
  inner: [inner],
  selectedInnerId: inner.id
})

export function initialWorkbench(): WorkbenchState {
  const placeholder = (n: number) => section(n, PLACEHOLDER_TYPE_ID, PLACEHOLDER_WIDTH)
  const first = outerTab(1, innerTab(2, [placeholder(3), placeholder(4)]))
  return { outer: [first], selectedOuterId: first.id, nextId: 5 }
}

const ids = (items: readonly { id: string }[]) => items.map((item) => item.id)
const has = (items: readonly { id: string }[], id: string) => items.some((item) => item.id === id)

const reordered = <T extends { id: string }>(items: T[], id: string, toIndex: number): T[] =>
  moveItem(ids(items), id, toIndex).map((next) => items.find((item) => item.id === next)!)

/** The row without `id`, and the selection that follows. */
function closed<T extends { id: string }>(items: T[], selectedId: string | null, id: string) {
  return {
    items: items.filter((item) => item.id !== id),
    selectedId: selectedId === id ? selectionAfterClose(ids(items), id) : selectedId
  }
}

/** `state` with the selected outer tab replaced; `state` itself when nothing changes. */
function onOuter(state: WorkbenchState, change: (outer: WbOuter) => WbOuter): WorkbenchState {
  const current = state.outer.find((o) => o.id === state.selectedOuterId)
  if (!current) return state
  const next = change(current)
  if (next === current) return state
  return { ...state, outer: state.outer.map((o) => (o === current ? next : o)) }
}

/** `state` with the selected inner tab replaced; `state` itself when nothing changes. */
function onInner(state: WorkbenchState, change: (inner: WbInner) => WbInner): WorkbenchState {
  return onOuter(state, (outer) => {
    const current = outer.inner.find((i) => i.id === outer.selectedInnerId)
    if (!current) return outer
    const next = change(current)
    if (next === current) return outer
    return { ...outer, inner: outer.inner.map((i) => (i === current ? next : i)) }
  })
}

function onSection(state: WorkbenchState, id: string, change: Partial<WbSection>): WorkbenchState {
  return onInner(state, (inner) =>
    has(inner.sections, id)
      ? { ...inner, sections: inner.sections.map((s) => (s.id === id ? { ...s, ...change } : s)) }
      : inner
  )
}

const allSectionIds = (state: WorkbenchState): string[] =>
  state.outer.flatMap((o) => o.inner.flatMap((i) => ids(i.sections)))

/** The ids of the sections in any tab of `prev` that are in no tab of `next` (RWB-18). */
export function removedSectionIds(prev: WorkbenchState, next: WorkbenchState): string[] {
  const left = new Set(allSectionIds(next))
  return allSectionIds(prev).filter((id) => !left.has(id))
}

export function reduce(state: WorkbenchState, action: WorkbenchAction): WorkbenchState {
  const n = state.nextId
  switch (action.type) {
    case 'select':
      if (action.level === 'outer') {
        return has(state.outer, action.id) ? { ...state, selectedOuterId: action.id } : state
      }
      return onOuter(state, (outer) =>
        has(outer.inner, action.id) ? { ...outer, selectedInnerId: action.id } : outer
      )

    case 'add': {
      if (action.level === 'outer') {
        const added = outerTab(n, innerTab(n + 1))
        return { outer: [...state.outer, added], selectedOuterId: added.id, nextId: n + 2 }
      }
      const added = innerTab(n)
      const next = onOuter(state, (outer) => ({
        ...outer,
        inner: [...outer.inner, added],
        selectedInnerId: added.id
      }))
      return next === state ? state : { ...next, nextId: n + 1 }
    }

    case 'close': {
      if (action.level === 'outer') {
        if (!has(state.outer, action.id)) return state
        const { items, selectedId } = closed(state.outer, state.selectedOuterId, action.id)
        return { ...state, outer: items, selectedOuterId: selectedId }
      }
      return onOuter(state, (outer) => {
        if (!has(outer.inner, action.id)) return outer
        const { items, selectedId } = closed(outer.inner, outer.selectedInnerId, action.id)
        return { ...outer, inner: items, selectedInnerId: selectedId }
      })
    }

    case 'reorder':
      if (action.level === 'outer') {
        if (!has(state.outer, action.id)) return state
        return { ...state, outer: reordered(state.outer, action.id, action.toIndex) }
      }
      return onOuter(state, (outer) =>
        has(outer.inner, action.id)
          ? { ...outer, inner: reordered(outer.inner, action.id, action.toIndex) }
          : outer
      )

    case 'addSection': {
      const added = section(n, action.sectionType, action.width)
      const next = onInner(state, (inner) => ({
        ...inner,
        sections: [...inner.sections, added],
        focusedSectionId: added.id
      }))
      return next === state ? state : { ...next, nextId: n + 1 }
    }

    case 'removeSection':
      return onInner(state, (inner) => {
        if (!has(inner.sections, action.id)) return inner
        const { items, selectedId } = closed(inner.sections, inner.focusedSectionId, action.id)
        return { ...inner, sections: items, focusedSectionId: selectedId }
      })

    case 'resizeSection':
      return onSection(state, action.id, { width: action.width })

    case 'pinSection':
      return onSection(state, action.id, { pinned: action.pinned })

    // Any id is taken up: the deck also reports sections the host adds itself, and an owner that
    // does not take the id up leaves the deck's focus out of step (RSD-28).
    case 'focusSection':
      return onInner(state, (inner) =>
        inner.focusedSectionId === action.id ? inner : { ...inner, focusedSectionId: action.id }
      )
  }
}
