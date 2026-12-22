import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type JSX,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode
} from 'react'
import './SectionDeck.css'
import {
  DEFAULT_MIN_WIDTH,
  clampWidth,
  deckLayout,
  resizeByKey,
  resolveDeckCommand,
  revealScroll,
  scrollDelta,
  scrollMotion,
  type DeckKeymap,
  type SectionMeasure
} from '../../../shared/sections'
import { chordOf } from '../../../shared/tabs'

export type DeckSection = {
  id: string
  /** Shown in the header and on the spine (RSD-3). */
  title: string
  /** Shown beside the title in the header and on the spine. */
  icon?: ReactNode
  /** CSS colour of the header stripe and the spine background (RSD-11). */
  color?: string
  /** CSS colour of text and icon drawn on `color` (RSD-11). */
  onColor?: string
  /** A pinned section is never covered (RSD-6). */
  pinned?: boolean
  /** Current width in px; the parent owns it (RSD-13). */
  width: number
  /** Smallest width a resize reports; default 160 (RSD-8). */
  minWidth?: number
  /** Largest width a resize reports; default unbounded (RSD-8). */
  maxWidth?: number
  /** The component shown in the section. */
  content: ReactNode
}

export type SectionDeckProps = {
  /** The sections, left to right (RSD-1). */
  sections: DeckSection[]
  /** Accessible name of the deck (RSD-12). */
  label: string
  /** Extra class on the root, for consumer theming (RSD-11). */
  className?: string
  /** Called to pin or unpin a section; a pin toggle shows only when this is given (RSD-7). */
  onPinChange?: (id: string, pinned: boolean) => void
  /** Called with a section's new width; a resize handle shows only when this is given (RSD-8). */
  onResize?: (id: string, width: number) => void
  /**
   * Chords per command, merged over the defaults: a supplied command replaces its default chords, an
   * empty array disables it. The scroll commands have no default chords (RSD-15).
   * A chord bound to several commands goes to the first of `focusPrevious`, `focusNext`,
   * `scrollLeft`, `scrollRight`, so reusing `h` and `l` for scrolling means emptying or rebinding the
   * focus commands.
   */
  keymap?: Partial<DeckKeymap>
}

/** Spine width used until a rendered spine can be measured (a deck with every section pinned). */
const FALLBACK_SPINE = 40

/** The spine fades in over this many spine widths of visible section beyond the spine (RSD-3). */
const FADE_SPINES = 2

type Resize = { id: string; startX: number; startWidth: number }

// A keyboard scroll under way (RSD-14): the physical key (`KeyboardEvent.code`, which unlike `key`
// does not change with Shift or CapsLock) that drives it, its direction (-1 or 1), where and when it
// started (ms, `performance.now()`), when the key was released (ms after the start), and the pending
// animation frame.
type KeyScroll = {
  code: string
  sign: number
  startLeft: number
  startedAt: number
  releasedAt: number | null
  frame: number
}

// Presentational deck of horizontally scrolling sections (RSD-1..RSD-13). The parent owns the
// sections, widths and pinned state; the scroll position lives in the DOM. Placement is computed by
// the pure layout rules and written straight to the DOM on scroll, with no render per scroll event.
export function SectionDeck({
  sections,
  label,
  className,
  onPinChange,
  onResize,
  keymap
}: SectionDeckProps): JSX.Element {
  const uid = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const resize = useRef<Resize | null>(null)
  const sectionsRef = useRef(sections)
  const observerRef = useRef<ResizeObserver | null>(null)
  const keyScroll = useRef<KeyScroll | null>(null)
  // Scroll keys now held, by `code` to direction, in the order they went down (RSD-16).
  const held = useRef(new Map<string, number>())

  function spineWidth(root: HTMLElement): number {
    // CSS caps a spine at its section's width, so the widest one is the true width.
    let widest = 0
    root.querySelectorAll<HTMLElement>(':scope > * > * > .section-deck__spine').forEach((spine) => {
      widest = Math.max(widest, spine.offsetWidth)
    })
    return widest > 0 ? widest : FALLBACK_SPINE
  }

  const measures = (): SectionMeasure[] =>
    sectionsRef.current.map((s) => ({ width: s.width, pinned: s.pinned }))

  // Writes each section's placement for the current scroll offset and deck width.
  function place(): void {
    const root = rootRef.current
    if (!root) return
    const spine = spineWidth(root)
    const layout = deckLayout(
      measures(),
      root.clientWidth,
      root.scrollLeft,
      spine,
      spine * FADE_SPINES
    )
    const elements = root.querySelectorAll<HTMLElement>(':scope > * > .section-deck__section')
    elements.forEach((el, i) => {
      const p = layout[i]
      if (!p) return
      el.style.setProperty('--_section-deck-rest', `${p.rest}px`)
      el.style.setProperty('--_section-deck-push', `${p.push}px`)
      el.style.setProperty('--_section-deck-spine-opacity', String(p.spineOpacity))
      if (p.collapsed) el.dataset.collapsed = 'true'
      else delete el.dataset.collapsed
      const spineEl = el.querySelector<HTMLElement>(':scope > .section-deck__spine')
      if (spineEl) spineEl.dataset.shown = String(p.spineOpacity > 0)
      // RSD-10: a collapsed section's header and content take no focus and no pointer input.
      el.querySelector<HTMLElement>(':scope > .section-deck__body')?.toggleAttribute(
        'inert',
        p.collapsed
      )
      // A collapsed section's handle lies under the next section.
      el.querySelector<HTMLElement>(':scope > .section-deck__resize')?.toggleAttribute(
        'inert',
        p.collapsed
      )
    })
  }

  // Runs on every render: the sections, widths and pinned state may all have changed.
  useLayoutEffect(() => {
    sectionsRef.current = sections
    place()
    // A change of the spine width (a custom property) must re-place the sections.
    rootRef.current
      ?.querySelectorAll<HTMLElement>(':scope > * > * > .section-deck__spine')
      .forEach((spine) => observerRef.current?.observe(spine))
  })

  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const observer = new ResizeObserver(() => place())
    observerRef.current = observer
    observer.observe(root)
    root
      .querySelectorAll<HTMLElement>(':scope > * > * > .section-deck__spine')
      .forEach((spine) => observer.observe(spine))
    return () => {
      observer.disconnect()
      observerRef.current = null
    }
    // `place` reads only refs and the DOM.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(
    () => () => {
      const k = keyScroll.current
      if (k) cancelAnimationFrame(k.frame)
    },
    []
  )

  // RSD-9: scroll to where the section rests fully visible, and move focus into the deck, since the
  // spine that had it is hidden once the section is uncovered.
  function reveal(index: number): void {
    const root = rootRef.current
    if (!root) return
    root.scrollLeft = revealScroll(measures(), index, root.clientWidth, spineWidth(root))
    place()
    root.focus({ preventScroll: true })
  }

  function report(section: DeckSection, width: number): void {
    const next = clampWidth(width, section.minWidth, section.maxWidth)
    if (next !== section.width) onResize?.(section.id, next)
  }

  function handleResizeKey(section: DeckSection, event: KeyboardEvent<HTMLElement>): void {
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return
    const next = resizeByKey(event.key, section)
    const handled = ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)
    if (!handled) return
    // The key belongs to the handle even at a bound, so the deck does not scroll instead.
    event.preventDefault()
    event.stopPropagation()
    if (next !== null) onResize?.(section.id, next)
  }

  function stopKeyScroll(): void {
    if (keyScroll.current) cancelAnimationFrame(keyScroll.current.frame)
    keyScroll.current = null
  }

  function startKeyScroll(code: string, sign: number): void {
    const root = rootRef.current
    if (!root) return
    stopKeyScroll()
    keyScroll.current = {
      code,
      sign,
      startLeft: root.scrollLeft,
      startedAt: performance.now(),
      releasedAt: null,
      frame: requestAnimationFrame(stepKeyScroll)
    }
  }

  // One frame of a keyboard scroll: the pure motion says how far it has come; it ends when the motion
  // is done or the range ends. A motion whose key was let go then gives way to the scroll key pressed
  // last that is still held, if any (RSD-16), unless it ended at the end of the range.
  function stepKeyScroll(now: number): void {
    const root = rootRef.current
    const k = keyScroll.current
    if (!root || !k) return
    const { distance, done } = scrollMotion(now - k.startedAt, k.releasedAt)
    const target = k.startLeft + k.sign * distance
    root.scrollLeft = target
    place()
    const atEnd = k.sign < 0 ? target <= 0 : target >= root.scrollWidth - root.clientWidth
    if (!done && !atEnd) {
      k.frame = requestAnimationFrame(stepKeyScroll)
      return
    }
    stopKeyScroll()
    // The end of the range ends the scroll whatever keys are held (RSD-17).
    const resume = atEnd || k.releasedAt === null ? undefined : [...held.current].pop()
    if (resume) startKeyScroll(resume[0], resume[1])
  }

  // RSD-14, RSD-15: scroll keys act only while the deck itself has focus; any other key is left
  // alone. A key press starts the motion, in its direction; a repeat of it is consumed and does
  // nothing more.
  function handleDeckKey(event: KeyboardEvent<HTMLElement>): void {
    if (event.target !== event.currentTarget) return
    const command = resolveDeckCommand(chordOf(event.nativeEvent), keymap)
    if (command !== 'scrollLeft' && command !== 'scrollRight') return
    // The key is the deck's even at either end of the range.
    event.preventDefault()
    event.stopPropagation()
    if (event.repeat) return
    const sign = scrollDelta(command, 1)
    held.current.delete(event.code)
    held.current.set(event.code, sign)
    startKeyScroll(event.code, sign)
  }

  // Releasing the key that drives the motion lets it end once it has covered its minimum step; any
  // other key's release only forgets that key.
  function handleDeckKeyUp(event: KeyboardEvent<HTMLElement>): void {
    held.current.delete(event.code)
    const k = keyScroll.current
    if (k && k.releasedAt === null && event.code === k.code) {
      k.releasedAt = performance.now() - k.startedAt
    }
  }

  function handleResizeDown(section: DeckSection, event: PointerEvent<HTMLElement>): void {
    if (event.button !== 0) return
    event.preventDefault()
    event.currentTarget.focus({ preventScroll: true })
    resize.current = { id: section.id, startX: event.clientX, startWidth: section.width }
    event.currentTarget.dataset.resizing = 'true'
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // The pointer may already be gone; the resize still follows the events that arrive.
    }
  }

  function handleResizeMove(section: DeckSection, event: PointerEvent<HTMLElement>): void {
    const r = resize.current
    if (!r || r.id !== section.id) return
    if ((event.buttons & 1) === 0) {
      endResize(event)
      return
    }
    report(section, r.startWidth + event.clientX - r.startX)
  }

  function endResize(event: PointerEvent<HTMLElement>): void {
    resize.current = null
    delete event.currentTarget.dataset.resizing
  }

  // ARIA's implicit maximum is 100, so an unbounded section gets a finite stand-in.
  const standInMax = sections.reduce((sum, s) => sum + s.width, 0)

  return (
    <div
      ref={rootRef}
      role="group"
      aria-label={label}
      tabIndex={0}
      className={className ? `section-deck ${className}` : 'section-deck'}
      data-testid="section-deck"
      onScroll={place}
      onKeyDown={handleDeckKey}
      onKeyUp={handleDeckKeyUp}
      onBlur={(event) => {
        if (event.target !== event.currentTarget) return
        held.current.clear()
        stopKeyScroll()
      }}
    >
      <div className="section-deck__track">
        {sections.map((section, index) => {
          const titleId = `${uid}-title-${index}`
          const style: Record<string, string> = { '--_section-deck-width': `${section.width}px` }
          if (section.color) style['--section-deck-section-color'] = section.color
          if (section.onColor) style['--section-deck-section-on-color'] = section.onColor
          const icon = section.icon ? (
            <span className="section-deck__icon" aria-hidden="true">
              {section.icon}
            </span>
          ) : null
          return (
            <section
              key={section.id}
              className="section-deck__section"
              aria-labelledby={titleId}
              data-id={section.id}
              data-pinned={section.pinned ? 'true' : undefined}
              style={style}
            >
              {section.pinned ? null : (
                <button
                  type="button"
                  className="section-deck__spine"
                  data-shown="false"
                  aria-label={`Show ${section.title}`}
                  onClick={() => reveal(index)}
                >
                  {icon}
                  <span className="section-deck__spine-title">{section.title}</span>
                </button>
              )}
              <div className="section-deck__body">
                <header className="section-deck__header">
                  {icon}
                  <span id={titleId} className="section-deck__title">
                    {section.title}
                  </span>
                  {onPinChange ? (
                    <button
                      type="button"
                      className="section-deck__pin"
                      aria-pressed={section.pinned === true}
                      aria-label={`Pin ${section.title}`}
                      onClick={() => onPinChange(section.id, !section.pinned)}
                    >
                      <span aria-hidden="true">{section.pinned ? '◆' : '◇'}</span>
                    </button>
                  ) : null}
                </header>
                <div className="section-deck__content">{section.content}</div>
              </div>
              {onResize ? (
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label={`Resize ${section.title}`}
                  aria-valuenow={section.width}
                  aria-valuemin={section.minWidth ?? DEFAULT_MIN_WIDTH}
                  aria-valuemax={section.maxWidth ?? standInMax}
                  tabIndex={0}
                  className="section-deck__resize"
                  onKeyDown={(event) => handleResizeKey(section, event)}
                  onPointerDown={(event) => handleResizeDown(section, event)}
                  onPointerMove={(event) => handleResizeMove(section, event)}
                  onPointerUp={endResize}
                  onPointerCancel={endResize}
                  onLostPointerCapture={endResize}
                />
              ) : null}
            </section>
          )
        })}
      </div>
    </div>
  )
}

export default SectionDeck
