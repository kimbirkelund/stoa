// Pure rules of the tab control: keymap and chords (RTC-8), orientation (RTC-9), stepping the
// selection (RTC-3, RTC-19), the active tab (RTC-6, RTC-7), selection after close (RTC-6),
// reordering within a row by keyboard (RTC-14, RTC-19) and by drop position (RTC-15).
// Unit-tested in tabs.test.ts; no DOM, no React.

/** A tab at either level. */
export interface TabNode {
  id: string
  label: string
  /** Shows a close button when true and the control is given `onClose`. */
  closable?: boolean
}

/** An outer tab; it owns one inner row. */
export interface OuterTab extends TabNode {
  tabs: TabNode[]
}

export type TabCommand =
  | 'previousOuter'
  | 'nextOuter'
  | 'previousInner'
  | 'nextInner'
  | 'moveOuterPrevious'
  | 'moveOuterNext'
  | 'moveInnerPrevious'
  | 'moveInnerNext'
  | 'close'
  | 'add'

export type Level = 'outer' | 'inner'
/** One place back (`-1`) or forward (`1`) in a row's order. */
export type Delta = -1 | 1
export type Orientation = 'horizontal' | 'vertical'

/** Chords bound to each command, in the format `[Ctrl+][Alt+][Shift+][Meta+]<key>`. */
export type Keymap = Record<TabCommand, readonly string[]>

/** The parts of a keyboard event the chord depends on. */
export interface KeyEventLike {
  key: string
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
  metaKey: boolean
}

/** An item's extent along its row's axis: `left`/`width` horizontally, `top`/`height` vertically. */
export interface AxisRect {
  start: number
  size: number
}

export const defaultKeymap: Keymap = {
  previousOuter: ['Shift+H'],
  nextOuter: ['Shift+L'],
  previousInner: ['Shift+J'],
  nextInner: ['Shift+K'],
  moveOuterPrevious: ['Ctrl+h'],
  moveOuterNext: ['Ctrl+l'],
  moveInnerPrevious: ['Ctrl+j'],
  moveInnerNext: ['Ctrl+k'],
  close: ['Delete'],
  add: ['Insert']
}

/** `vertical` only for the trimmed value `vertical`; anything else is `horizontal`. */
export function parseOrientation(raw: string | null | undefined): Orientation {
  return raw?.trim() === 'vertical' ? 'vertical' : 'horizontal'
}

/** The canonical chord of a key event; a space is `Space`. */
export function chordOf(event: KeyEventLike): string {
  const mods = [
    event.ctrlKey && 'Ctrl',
    event.altKey && 'Alt',
    event.shiftKey && 'Shift',
    event.metaKey && 'Meta'
  ].filter((m): m is string => m !== false)
  return [...mods, event.key === ' ' ? 'Space' : event.key].join('+')
}

/** Overrides replace a command's chords entirely; an empty array disables the command. */
export function mergeKeymap(overrides: Partial<Keymap> = {}): Keymap {
  const merged: Keymap = { ...defaultKeymap }
  for (const command of Object.keys(defaultKeymap) as TabCommand[]) {
    const override = overrides[command]
    if (override !== undefined) merged[command] = override
  }
  return merged
}

/** The command bound to exactly this chord, or `null`. */
export function resolveCommand(keymap: Keymap, chord: string): TabCommand | null {
  for (const command of Object.keys(keymap) as TabCommand[]) {
    if (keymap[command].includes(chord)) return command
  }
  return null
}

/**
 * The index `id` moves to one place back or forward. Past either end it is the other end with
 * `wrap`, else `null`; also `null` for an unknown id and when there is no other tab.
 */
export function reorderTarget(
  ids: readonly string[],
  id: string,
  delta: Delta,
  wrap: boolean
): number | null {
  const index = ids.indexOf(id)
  if (index < 0 || ids.length < 2) return null
  const target = index + delta
  if (target >= 0 && target < ids.length) return target
  return wrap ? (target + ids.length) % ids.length : null
}

/** The tab before or after the selected one, by the rules of `reorderTarget`. */
export function stepSelection(
  ids: readonly string[],
  selectedId: string | null,
  delta: Delta,
  wrap: boolean
): string | null {
  if (selectedId === null) return null
  const target = reorderTarget(ids, selectedId, delta, wrap)
  return target === null ? null : ids[target]
}

/**
 * The tab that `close` and `add` act on: the selected inner tab when the selected outer tab has
 * inner tabs, otherwise the selected outer tab; `null` when that tab is not selected.
 */
export function activeTab(
  selectedOuterId: string | null,
  selectedInnerId: string | null,
  innerTabs: readonly TabNode[]
): { level: Level; id: string } | null {
  if (innerTabs.length === 0) {
    return selectedOuterId === null ? null : { level: 'outer', id: selectedOuterId }
  }
  const inner = innerTabs.find((t) => t.id === selectedInnerId)
  return inner ? { level: 'inner', id: inner.id } : null
}

/**
 * The gap a dragged tab drops into, as an insert-before index in the current list: before the first
 * item whose midpoint lies past `pointer`, else after the last; `dropTarget` turns it into the index
 * `moveItem` takes. `rects` and `pointer` are measured along the row's axis, in row order; the orientation
 * only says which axis that was.
 */
export function dropIndex(
  rects: readonly AxisRect[],
  pointer: number,
  _orientation: Orientation
): number {
  const index = rects.findIndex((r) => r.start + r.size / 2 > pointer)
  return index < 0 ? rects.length : index
}

/**
 * The final index for a tab at `fromIndex` dropped into `gap` (from `dropIndex` over all items, the
 * dragged one included); `null` for either gap beside it, where the order would not change.
 */
export function dropTarget(gap: number, fromIndex: number): number | null {
  if (gap === fromIndex || gap === fromIndex + 1) return null
  return gap > fromIndex ? gap - 1 : gap
}

/**
 * A new array with `id` moved to `toIndex`, clamped to the list; an unchanged copy for an unknown
 * id.
 */
export function moveItem(ids: readonly string[], id: string, toIndex: number): string[] {
  const result = [...ids]
  const from = result.indexOf(id)
  if (from < 0) return result
  result.splice(from, 1)
  result.splice(Math.min(Math.max(toIndex, 0), result.length), 0, id)
  return result
}

/** The tab to select after `closedId` goes: next, else previous, else `null`. */
export function selectionAfterClose(ids: readonly string[], closedId: string): string | null {
  const index = ids.indexOf(closedId)
  if (index < 0) return null
  return ids[index + 1] ?? ids[index - 1] ?? null
}
