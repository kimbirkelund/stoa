// Pure rules of the tab control: keymap and chords (RTC-8), orientation (RTC-9), focus movement
// along a row (RTC-3) and between regions (RTC-5), selection after close (RTC-6).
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
  'left' | 'right' | 'up' | 'down' | 'first' | 'last' | 'activate' | 'close' | 'add'

export type Direction = 'left' | 'right' | 'up' | 'down'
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

export type NavResult = { kind: 'tab'; index: number } | { kind: 'leave' }

export interface Rect {
  left: number
  top: number
  right: number
  bottom: number
}

/** A focus region (outer row, inner row, panel) with its rendered rectangle. */
export interface Region {
  id: string
  rect: Rect
}

export const defaultKeymap: Keymap = {
  left: ['h', 'ArrowLeft'],
  down: ['j', 'ArrowDown'],
  up: ['k', 'ArrowUp'],
  right: ['l', 'ArrowRight'],
  first: ['Home'],
  last: ['End'],
  activate: ['Enter', 'Space'],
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

/** Adjacent tab for a direction along the row's axis; `leave` across it or past either end. */
export function navigate(
  direction: Direction,
  orientation: Orientation,
  index: number,
  count: number
): NavResult {
  const [back, forward]: Direction[] =
    orientation === 'horizontal' ? ['left', 'right'] : ['up', 'down']
  const target = direction === back ? index - 1 : direction === forward ? index + 1 : -1
  return target >= 0 && target < count ? { kind: 'tab', index: target } : { kind: 'leave' }
}

const TOLERANCE = 1

/**
 * The nearest region whose near edge lies at or beyond the source's far edge in `direction`
 * (1px tolerance). Ties go to the smallest centre distance on the other axis.
 */
export function regionInDirection(
  from: Rect,
  candidates: readonly Region[],
  direction: Direction
): Region | null {
  const horizontal = direction === 'left' || direction === 'right'
  const centre = (r: Rect): number => (horizontal ? (r.top + r.bottom) / 2 : (r.left + r.right) / 2)
  const gap = (r: Rect): number => {
    switch (direction) {
      case 'right':
        return r.left - from.right
      case 'left':
        return from.left - r.right
      case 'down':
        return r.top - from.bottom
      case 'up':
        return from.top - r.bottom
    }
  }

  let best: Region | null = null
  let bestGap = 0
  let bestOff = 0
  for (const candidate of candidates) {
    const raw = gap(candidate.rect)
    if (raw < -TOLERANCE) continue
    const g = Math.max(raw, 0)
    const off = Math.abs(centre(candidate.rect) - centre(from))
    if (best === null || g < bestGap || (g === bestGap && off < bestOff)) {
      best = candidate
      bestGap = g
      bestOff = off
    }
  }
  return best
}

/** The tab to select or focus after `closedId` goes: next, else previous, else `null`. */
export function selectionAfterClose(ids: readonly string[], closedId: string): string | null {
  const index = ids.indexOf(closedId)
  if (index < 0) return null
  return ids[index + 1] ?? ids[index - 1] ?? null
}
