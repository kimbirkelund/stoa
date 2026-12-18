// Pure rules of the section deck: where each section sits for a scroll offset (RSD-1, RSD-2), spine
// fade and collapse (RSD-3), resting fully visible and the stack scrolling out (RSD-4, RSD-5),
// pinning (RSD-6), resize bounds (RSD-8), the reveal offset (RSD-9) and the keyboard scroll keymap
// and step (RSD-14, RSD-15).
// Unit-tested in sections.test.ts; no DOM, no React. All values are px along the horizontal axis,
// positions measured from the deck's left edge.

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

/**
 * Where each section comes to rest (RSD-4): its stack position, moved left by whatever lets it be
 * fully visible and centred in a deck `viewport` wide before the next section covers it (a section
 * wider than the deck counts as centred at the left edge), and by no less than the section before it.
 */
export function restOffsets(
  sections: readonly SectionMeasure[],
  viewport: number,
  spine: number
): number[] {
  const out: number[] = []
  let stack = 0
  let shift = 0
  for (const section of sections) {
    const centred = Math.max(0, (viewport - section.width) / 2)
    shift = Math.max(shift, stack - Math.min(stack, centred))
    out.push(stack - shift)
    stack += stackSize(section, spine)
  }
  return out
}

const total = (sections: readonly SectionMeasure[]): number =>
  sections.reduce((sum, s) => sum + s.width, 0)

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max)

/**
 * The placement of every section for a scroll offset. A section sits at its natural position until
 * it reaches its rest offset, then stays; the next section, arriving, pushes it left when their
 * rest offsets lie closer than its stack size (RSD-5). `fade` is the visible width beyond the spine
 * over which the spine fades in (RSD-3).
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
  let nextLeft = Infinity
  for (let i = sections.length - 1; i >= 0; i--) {
    const section = sections[i]
    natural -= section.width
    const base = Math.max(natural - s, rests[i])
    const left = Math.min(base, nextLeft - stackSize(section, spine))
    const visible = Math.min(section.width, nextLeft - left)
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
    nextLeft = left
  }
  return out
}

/** The scroll offset at which section `index` comes to rest, fully visible (RSD-9); 0 if unknown. */
export function revealScroll(
  sections: readonly SectionMeasure[],
  index: number,
  viewport: number,
  spine: number
): number {
  if (index < 0 || index >= sections.length) return 0
  const natural = total(sections.slice(0, index))
  const rest = restOffsets(sections, viewport, spine)[index]
  return clamp(natural - rest, 0, Math.max(0, total(sections) - viewport))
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

/** Commands that scroll the deck from the keyboard (RSD-14, RSD-15). */
export type DeckCommand = 'scrollLeft' | 'scrollRight'

/** Chords per command, in the format of `chordOf` in tabs.ts: `[Ctrl+][Alt+][Shift+][Meta+]<key>`. */
export type DeckKeymap = Record<DeckCommand, readonly string[]>

export const defaultDeckKeymap: DeckKeymap = {
  scrollLeft: ['h', 'ArrowLeft'],
  scrollRight: ['l', 'ArrowRight']
}

/** Smallest scroll offset change of one scroll command: a tap moves this far. */
export const SCROLL_STEP = 40

/** Speed of keyboard scrolling in px per second; a tap of `SCROLL_STEP` takes about 110ms. */
export const SCROLL_SPEED = 360

/**
 * The command bound to exactly this chord, or `null`. An override replaces a command's chords
 * entirely; an empty array disables the command.
 */
export function resolveDeckCommand(
  chord: string,
  overrides: Partial<DeckKeymap> = {}
): DeckCommand | null {
  const keymap: DeckKeymap = { ...defaultDeckKeymap }
  for (const command of Object.keys(defaultDeckKeymap) as DeckCommand[]) {
    const override = overrides[command]
    if (override !== undefined) keymap[command] = override
  }
  for (const command of Object.keys(keymap) as DeckCommand[]) {
    if (keymap[command].includes(chord)) return command
  }
  return null
}

/** The scroll offset change for a command: negative for `scrollLeft`, positive for `scrollRight`. */
export function scrollDelta(command: DeckCommand, step: number): number {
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
