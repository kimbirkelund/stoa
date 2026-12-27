// Pure rules of the section deck: where each section sits for a scroll offset (RSD-1, RSD-2), spine
// fade and collapse (RSD-3), resting fully visible and the stack scrolling out (RSD-4, RSD-5),
// pinning (RSD-6), resize bounds (RSD-8), the reveal offset (RSD-9), the keymap and
// keyboard scroll step (RSD-14, RSD-15) and the focused section (RSD-18, RSD-21, RSD-22, RSD-24)
// its reveal (RSD-26, RSD-27), and focus and sections given by an owner (RSD-28, RSD-29).
// Unit-tested in sections.test.ts; no DOM, no React. All values are px along the horizontal axis,
// positions measured from the deck's left edge.

import { stepSelection, type Delta } from './tabs'

/** What the layout needs to know about a section. */
export interface SectionMeasure {
  width: number
  /** A pinned section is never covered: it takes its full width in the stack. */
  pinned?: boolean
}

/** Where a section sits for one scroll offset. */
export interface SectionPlacement {
  /** Left edge on screen. */
  left: number
  /** Where the section comes to rest (`restOffsets`); `left` without a push is never below it. */
  rest: number
  /** How far the next section has pushed this one left of where it would otherwise be; <= 0. */
  push: number
  /** Width not covered by the next section. */
  visible: number
  /** Opacity of the spine, 0 to 1; always 0 for a pinned section and for the last one. */
  spineOpacity: number
  /** True when an unpinned section is covered down to its spine. */
  collapsed: boolean
}

/** Bounds of a resize. */
export interface ResizeBounds {
  width: number
  minWidth?: number
  maxWidth?: number
}

/** Smallest width a resize reports when a section gives no `minWidth`. */
export const DEFAULT_MIN_WIDTH = 160

/** Width change of one `ArrowLeft` or `ArrowRight` on a resize handle. */
export const RESIZE_STEP = 16

/** The room a section takes in the stack: its spine, or its full width when pinned. */
export function stackSize(section: SectionMeasure, spine: number): number {
  return section.pinned ? section.width : Math.min(spine, section.width)
}

/** Left edge of a section in the middle of the deck; 0 for one wider than the deck. */
const centredLeft = (width: number, viewport: number): number => Math.max(0, (viewport - width) / 2)

/**
 * Where each section comes to rest (RSD-4): fully visible and as near to centred in a deck
 * `viewport` wide as the pinned sections before it allow. With `wall` the right edge of the nearest
 * pinned section before it, as that stands at rest (0 if none), a section rests at
 * `min(max(wall, centred), fit)`, where `fit` is the furthest right it is still fully visible, and
 * no further right than `limit`, the previous section's rest plus its stack size, so no gap opens
 * behind a spine. It moves into a pinned section only when it would not otherwise fit.
 */
export function restOffsets(
  sections: readonly SectionMeasure[],
  viewport: number,
  spine: number
): number[] {
  const out: number[] = []
  let wall = 0
  let limit = 0
  for (const section of sections) {
    const centred = centredLeft(section.width, viewport)
    const fit = Math.max(0, viewport - section.width)
    const rest = Math.min(Math.min(Math.max(wall, centred), fit), limit)
    out.push(rest)
    wall = section.pinned ? rest + section.width : Math.min(wall, rest)
    limit = rest + stackSize(section, spine)
  }
  return out
}

const total = (sections: readonly SectionMeasure[]): number =>
  sections.reduce((sum, s) => sum + s.width, 0)

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max)

/**
 * The placement of every section for a scroll offset. A section sits at its natural position until
 * it reaches its rest offset, then stays. Walking last to first, an unpinned section stops its stack
 * size (`min(spine, width)`) short of the section after it (RSD-5); a pinned section is a wall: what
 * lies right of it, once collapsed, slides under it instead of pushing it. A pinned section is
 * pushed only by a pinned section after it, or by the unpushed position of a later section, which
 * happens only when that section would not otherwise fit (RSD-6). `fade` is the visible width
 * beyond the spine over which the spine fades in (RSD-3).
 */
export function deckLayout(
  sections: readonly SectionMeasure[],
  viewport: number,
  scroll: number,
  spine: number,
  fade: number
): SectionPlacement[] {
  const rests = restOffsets(sections, viewport, spine)
  const s = clamp(scroll, 0, Math.max(0, total(sections) - viewport))
  const out = new Array<SectionPlacement>(sections.length)
  let natural = total(sections)
  // `soft` is where the next section starts. `hard` is the least unpushed position (base) of the
  // later sections, up to and including the next pinned section's left, which a pinned section
  // must clear.
  let soft = Infinity
  let hard = Infinity
  for (let i = sections.length - 1; i >= 0; i--) {
    const section = sections[i]
    natural -= section.width
    const base = Math.max(natural - s, rests[i])
    const left = section.pinned
      ? Math.min(base, hard - section.width)
      : Math.min(base, soft - stackSize(section, spine))
    const visible = Math.min(section.width, soft - left)
    const strip = Math.min(spine, section.width)
    const covered = !section.pinned && visible < section.width
    out[i] = {
      left,
      rest: rests[i],
      push: left - base,
      visible,
      spineOpacity: !covered ? 0 : fade <= 0 ? 1 : clamp(1 - (visible - strip) / fade, 0, 1),
      collapsed: covered && visible <= strip
    }
    hard = section.pinned ? left : Math.min(hard, base)
    soft = left
  }
  return out
}

/**
 * The scroll offset that puts section `index` in the middle of the deck, or as near to it as the
 * pinned sections before it allow, clamped to the scroll range (RSD-9); 0 if unknown. Its rest offset
 * is right of the middle only because of a pinned section, and it cannot be moved left of that.
 */
export function revealScroll(
  sections: readonly SectionMeasure[],
  index: number,
  viewport: number,
  spine: number
): number {
  if (index < 0 || index >= sections.length) return 0
  const natural = total(sections.slice(0, index))
  const rest = restOffsets(sections, viewport, spine)[index]
  const left = Math.max(rest, centredLeft(sections[index].width, viewport))
  return clamp(natural - left, 0, Math.max(0, total(sections) - viewport))
}

/** Overlap or overhang in px that still counts as none: browsers round scroll offsets. */
const VISIBLE_TOLERANCE = 1

/**
 * True when nothing of section `index` is cut off by the deck's edges or lies under another section
 * (RSD-26). One wider than the deck can never be, and counts as fully visible while it fills the
 * deck.
 */
export function isFullyVisible(
  sections: readonly SectionMeasure[],
  index: number,
  viewport: number,
  scroll: number,
  spine: number
): boolean {
  if (index < 0 || index >= sections.length) return false
  const layout = deckLayout(sections, viewport, scroll, spine, 0)
  const { width, pinned } = sections[index]
  // Pinned sections paint above the ones after them that slide under them.
  const covered = sections
    .slice(0, index)
    .reduce((edge, s, i) => (s.pinned ? Math.max(edge, layout[i].left + s.width) : edge), 0)
  const start = Math.max(layout[index].left, covered, 0)
  const end = Math.min(layout[index].left + (pinned ? width : layout[index].visible), viewport)
  return end - start >= Math.min(width, viewport) - VISIBLE_TOLERANCE
}

/**
 * Where to scroll to when section `index` takes focus with the deck at `scroll`: `null` when it is
 * fully visible there, so the deck stays put, else its reveal offset (RSD-26).
 */
export function revealTarget(
  sections: readonly SectionMeasure[],
  index: number,
  viewport: number,
  scroll: number,
  spine: number
): number | null {
  if (isFullyVisible(sections, index, viewport, scroll, spine)) return null
  return revealScroll(sections, index, viewport, spine)
}

/** Duration in ms of the smooth scroll that reveals a section (RSD-27). */
export const REVEAL_MS = 200

/**
 * The scroll offset `elapsed` ms into a reveal scroll. It starts fast and slows down, so one that is
 * retargeted on the way keeps moving.
 */
export function revealMotion(
  from: number,
  to: number,
  elapsed: number
): { left: number; done: boolean } {
  if (elapsed >= REVEAL_MS) return { left: to, done: true }
  const remaining = 1 - Math.max(0, elapsed) / REVEAL_MS
  return { left: from + (to - from) * (1 - remaining ** 3), done: false }
}

/** A width in whole px within the bounds; the minimum wins over a smaller maximum (RSD-8). */
export function clampWidth(
  width: number,
  minWidth: number = DEFAULT_MIN_WIDTH,
  maxWidth: number = Infinity
): number {
  return Math.round(Math.max(Math.min(width, maxWidth), minWidth))
}

/**
 * The width a key on a resize handle asks for (RSD-8): a step for `ArrowLeft`/`ArrowRight`, the
 * minimum for `Home`, the maximum for `End`. `null` for any other key, for `End` without a maximum,
 * and when the width would not change.
 */
export function resizeByKey(key: string, bounds: ResizeBounds): number | null {
  const { width, minWidth = DEFAULT_MIN_WIDTH, maxWidth = Infinity } = bounds
  let target: number
  switch (key) {
    case 'ArrowLeft':
      target = width - RESIZE_STEP
      break
    case 'ArrowRight':
      target = width + RESIZE_STEP
      break
    case 'Home':
      target = minWidth
      break
    case 'End':
      if (!Number.isFinite(maxWidth)) return null
      target = maxWidth
      break
    default:
      return null
  }
  const next = clampWidth(target, minWidth, maxWidth)
  return next === width ? null : next
}

/** Commands that scroll the deck from the keyboard (RSD-14). */
export type ScrollCommand = 'scrollLeft' | 'scrollRight'

/**
 * Commands the deck handles from the keyboard: moving section focus (RSD-21), scrolling and entering
 * the focused section's content (RSD-30).
 */
export type DeckCommand = 'focusPrevious' | 'focusNext' | ScrollCommand | 'enterContent'

/** The one command handled inside a section's content: focus goes back to the section (RSD-31). */
export type ContentCommand = 'leaveContent'

/** Chords per command, in the format of `chordOf` in tabs.ts: `[Ctrl+][Alt+][Shift+][Meta+]<key>`. */
export type DeckKeymap = Record<DeckCommand | ContentCommand, readonly string[]>

export const defaultDeckKeymap: DeckKeymap = {
  focusPrevious: ['h'],
  focusNext: ['l'],
  scrollLeft: [],
  scrollRight: [],
  enterContent: ['i'],
  leaveContent: ['Escape']
}

/** Smallest scroll offset change of one scroll command: a tap moves this far. */
export const SCROLL_STEP = 40

/** Speed of keyboard scrolling in px per second; a tap of `SCROLL_STEP` takes about 110ms. */
export const SCROLL_SPEED = 360

/**
 * The command bound to exactly this chord on a section element, or `null`; `leaveContent` is none, as
 * it acts only inside content. An override replaces a command's chords entirely; an empty array
 * disables the command.
 */
export function resolveDeckCommand(
  chord: string,
  overrides: Partial<DeckKeymap> = {}
): DeckCommand | null {
  for (const command of Object.keys(defaultDeckKeymap) as (keyof DeckKeymap)[]) {
    if (command === 'leaveContent') continue
    if ((overrides[command] ?? defaultDeckKeymap[command]).includes(chord)) return command
  }
  return null
}

/**
 * True for a chord that takes focus from a section's content back to the section (RSD-31), by the
 * same keymap and overrides.
 */
export function isLeaveChord(chord: string, overrides: Partial<DeckKeymap> = {}): boolean {
  return (overrides.leaveContent ?? defaultDeckKeymap.leaveContent).includes(chord)
}

/**
 * The section a focus command moves to: the one before or after the focused one, past either end the
 * other end with `wrap` (RSD-21, RSD-22). `null` when there is nothing to move to: at an end without
 * `wrap`, in a deck of one section, or for an id that is not in the list.
 */
export function focusTarget(
  ids: readonly string[],
  focusedId: string | null,
  delta: Delta,
  wrap: boolean
): string | null {
  return stepSelection(ids, focusedId, delta, wrap)
}

/**
 * The focused section after the list changes from `previousIds` to `ids`: the same one while it is
 * there, else the one now at its index, or the last (RSD-24). The first section when none was
 * focused (RSD-18); `null` only for an empty list.
 */
export function focusedAfterChange(
  previousIds: readonly string[],
  ids: readonly string[],
  focusedId: string | null
): string | null {
  if (ids.length === 0) return null
  if (focusedId !== null && ids.includes(focusedId)) return focusedId
  const index = focusedId === null ? 0 : Math.max(0, previousIds.indexOf(focusedId))
  return ids[Math.min(index, ids.length - 1)]
}

/**
 * The focused section given the owner's `ownerId`: that one when it is in the list, else by the rule
 * of `focusedAfterChange` from the section focused before (RSD-28).
 */
export function focusedSection(
  previousIds: readonly string[],
  ids: readonly string[],
  previousId: string | null,
  ownerId: string | undefined
): string | null {
  if (ownerId !== undefined && ids.includes(ownerId)) return ownerId
  return focusedAfterChange(previousIds, ids, previousId)
}

/** True when a list shares no section with the one before it, as when a tab is switched (RSD-29). */
export function isReplaced(previousIds: readonly string[], ids: readonly string[]): boolean {
  return ids.length > 0 && !ids.some((id) => previousIds.includes(id))
}

/** The scroll offset change for a command: negative for `scrollLeft`, positive for `scrollRight`. */
export function scrollDelta(command: ScrollCommand, step: number): number {
  return command === 'scrollLeft' ? -step : step
}

/** Where a keyboard scroll stands (RSD-14). */
export interface ScrollMotion {
  /** Distance travelled so far, px, in the direction of the command; never negative. */
  distance: number
  /** True once the motion has ended; no later time moves it further. */
  done: boolean
}

/**
 * The keyboard scroll `elapsed` ms after the key went down, at `SCROLL_SPEED`. While the key is held
 * (`releasedAt` null) it goes on; released, it stops where it is, but not before `SCROLL_STEP`.
 */
export function scrollMotion(elapsed: number, releasedAt: number | null): ScrollMotion {
  const travelled = (Math.max(0, elapsed) * SCROLL_SPEED) / 1000
  if (releasedAt === null) return { distance: travelled, done: false }
  const stop = Math.max(SCROLL_STEP, (Math.max(0, releasedAt) * SCROLL_SPEED) / 1000)
  // The tolerance absorbs float rounding, so a motion timed to end exactly there is done.
  const done = travelled >= stop - 1e-9
  return { distance: done ? stop : travelled, done }
}
