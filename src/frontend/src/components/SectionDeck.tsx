import {
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type Ref,
  type WheelEvent
} from 'react'
import './SectionDeck.css'
import {
  DEFAULT_MIN_WIDTH,
  SCROLL_STEP,
  clampWidth,
  deckLayout,
  focusTarget,
  focusedSection,
  isLeaveChord,
  isReplaced,
  resizeByKey,
  resolveDeckCommand,
  revealScroll,
  revealMotion,
  revealTarget,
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

export type ScrollDirection = 'left' | 'right'

/** What an owner can make the deck do without a key press. Each does nothing if there is nothing to do. */
export type SectionDeckHandle = {
  /** Moves focus into the focused section's content, to the element that RSD-30 gives (RCM-23). */
  enterContent(): void
  /** Moves focus from inside the focused section's content to the section (RCM-24). */
  leaveContent(): void
  /**
   * Scrolls at once by one step, within the scroll range (RCM-22). During a reveal it counts from
   * where that ends, so that the result does not depend on the moment.
   */
  scrollBy(direction: ScrollDirection): void
}

export type SectionDeckProps = {
  ref?: Ref<SectionDeckHandle>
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
   * `scrollLeft`, `scrollRight`, `enterContent`, so reusing `h` and `l` for scrolling means emptying or
   * rebinding the focus commands. `leaveContent` acts only inside content, so it shares no precedence
   * with them; content never sees its chords.
   */
  keymap?: Partial<DeckKeymap>
  /** Whether `focusPrevious` and `focusNext` wrap past the ends; default false (RSD-22). */
  wrap?: boolean
  /**
   * Id of the focused section, for an owner that keeps it, for example per tab. It decides while it
   * is in the list; otherwise, and without it, the deck keeps the focused section itself (RSD-28).
   */
  focusedId?: string
  /**
   * Called with the new id when the deck itself changes the focused section (RSD-28). An owner that
   * gives `focusedId` takes the id up in this call, synchronously; one that does so later pulls focus
   * back in between. It may store the id elsewhere at its leisure.
   */
  onFocusChange?: (id: string) => void
}

/** Spine width used until a rendered spine can be measured (a deck with every section pinned). */
const FALLBACK_SPINE = 40

/** The spine fades in over this many spine widths of visible section beyond the spine (RSD-3). */
const FADE_SPINES = 2

type Resize = { id: string; startX: number; startWidth: number }

// An editing host without a `tabindex` attribute is in the tab order, yet reports a tab index of -1.
const isTabbable = (element: HTMLElement): boolean =>
  element.tabIndex >= 0 ||
  (!element.hasAttribute('tabindex') &&
    element.matches('[contenteditable]:not([contenteditable="false" i])'))

// Focuses the first element in the tab order of `container`, if there is one (RSD-30). The browser
// itself turns down what is disabled, hidden or inert, so each candidate is tried until one takes it.
function focusFirstTabbable(container: HTMLElement): void {
  const order = (element: HTMLElement): number =>
    element.tabIndex > 0 ? element.tabIndex : Infinity
  const candidates = [...container.querySelectorAll<HTMLElement>('*')]
    .filter(isTabbable)
    // Positive tab indexes come first, in ascending order; the sort keeps document order otherwise.
    .sort((a, b) => (order(a) === order(b) ? 0 : order(a) - order(b)))
  for (const element of candidates) {
    element.focus()
    if (document.activeElement === element) return
  }
}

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

/** Wheel events closer together than this, in ms, are one scroll, momentum included (RSD-27). */
const WHEEL_GAP = 150

// A smooth scroll under way that reveals a section (RSD-27): the section it puts in the middle and
// the one focused last, which differs when that is in view there anyway; where and when it started,
// where it ends, the offset it wrote last, whether the user has done anything since that may scroll
// the deck, and the pending animation frame.
type Reveal = {
  id: string
  focusedId: string
  from: number
  to: number
  startedAt: number
  lastLeft: number
  userInput: boolean
  frame: number
}

// Presentational deck of horizontally scrolling sections (RSD-1..RSD-32). The parent owns the
// sections, widths and pinned state; the deck keeps only the focused section, unless the parent does,
// and the scroll position lives in the DOM. Placement is computed by the pure layout rules and written straight to the DOM on
// scroll, with no render per scroll event.
export function SectionDeck({
  ref,
  sections,
  label,
  className,
  onPinChange,
  onResize,
  keymap,
  wrap = false,
  focusedId: ownerId,
  onFocusChange
}: SectionDeckProps): JSX.Element {
  const uid = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const resize = useRef<Resize | null>(null)
  const sectionsRef = useRef(sections)
  const observerRef = useRef<ResizeObserver | null>(null)
  const keyScroll = useRef<KeyScroll | null>(null)
  const revealing = useRef<Reveal | null>(null)
  // When the latest run of wheel events began and when its last event came (event time stamps).
  const wheel = useRef({ began: -Infinity, last: -Infinity })
  // Scroll keys now held, by `code` to direction, in the order they went down (RSD-16).
  const held = useRef(new Map<string, number>())
  // Set while React commits the removal of a section that has focus, on itself or inside it (RSD-24).
  const removedWithFocus = useRef(false)

  // The focused section (RSD-18), with the ids it was chosen from, so that a changed list can be told
  // and the focused section's old index found (RSD-24).
  const ids = sections.map((s) => s.id)
  const [focused, setFocused] = useState(() => ({
    ids,
    id: focusedSection([], ids, null, ownerId)
  }))
  const focusedId = focusedSection(focused.ids, ids, focused.id, ownerId)
  if (
    focusedId !== focused.id ||
    ids.length !== focused.ids.length ||
    ids.some((id, i) => id !== focused.ids[i])
  ) {
    setFocused({ ids, id: focusedId })
  }
  // The focused section as last reported or rendered; ahead of the state between two key events.
  const currentId = useRef(focusedId)
  // The ids and the owner's id of the render before; no ids before the first one, so that a deck
  // opens with its focused section in view (RSD-29).
  const rendered = useRef<{ ids: string[]; ownerId?: string }>({ ids: [] })

  // The cleanup runs before the element leaves the document, while the focus it holds is still there.
  const sectionRef = useCallback(
    (element: HTMLElement) => () => {
      if (element.contains(document.activeElement)) removedWithFocus.current = true
    },
    []
  )

  // This deck's section elements, in order; not those of a deck nested in a section.
  const sectionElements = (): HTMLElement[] => [
    ...(rootRef.current?.querySelectorAll<HTMLElement>(':scope > * > .section-deck__section') ?? [])
  ]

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
    sectionElements().forEach((el, i) => {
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

    const before = rendered.current
    const previousId = currentId.current
    const lostFocus = removedWithFocus.current
    rendered.current = { ids, ownerId }
    currentId.current = focusedId
    // An empty list has nothing to focus; the next one with sections gets the focus that was lost.
    removedWithFocus.current = lostFocus && ids.length === 0
    const replaced = isReplaced(before.ids, ids)
    const index = focusedId === null ? -1 : ids.indexOf(focusedId)

    // RSD-28: the focused section was removed and the deck chose another. Standing in for an owner's
    // section that is not in the list yet, or not at all, is no news, nor is a replacement (RSD-29).
    const removed = previousId !== null && !ids.includes(previousId) && !replaced
    const owned = ownerId !== undefined && ownerId !== previousId
    if (removed && !owned && focusedId !== null) onFocusChange?.(focusedId)

    if (lostFocus || replaced) {
      endKeyScroll()
      // It was heading for an offset in the old list.
      stopReveal()
      if (index < 0) return
      // Focus follows (RSD-24, RSD-29), unless something else took it in the same update.
      const active = document.activeElement
      const follow = lostFocus && (active === null || active === document.body)
      if (replaced) revealSection(index, true)
      if (follow) focusSection(index)
      return
    }
    // RSD-28: the owner moved the focus, or its section has arrived; the deck's own changes come back
    // as `previousId`.
    const ownerActed =
      ownerId !== before.ownerId || (ownerId !== undefined && !before.ids.includes(ownerId))
    if (ownerActed && focusedId === ownerId && focusedId !== previousId) {
      revealSection(index)
      const root = rootRef.current
      const active = document.activeElement
      if (root?.contains(active) && !sectionElements()[index]?.contains(active)) {
        focusSection(index)
      }
      return
    }
    followLayout()
  })

  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const observer = new ResizeObserver(() => {
      place()
      followLayout()
    })
    observerRef.current = observer
    observer.observe(root)
    root
      .querySelectorAll<HTMLElement>(':scope > * > * > .section-deck__spine')
      .forEach((spine) => observer.observe(spine))
    return () => {
      observer.disconnect()
      observerRef.current = null
    }
    // `place` and `followLayout` read only refs and the DOM.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(
    () => () => {
      stopKeyScroll()
      stopReveal()
    },
    []
  )

  function adopt(id: string): void {
    if (id === currentId.current) return
    currentId.current = id
    setFocused((current) => ({ ...current, id }))
    onFocusChange?.(id)
  }

  // RSD-9, RSD-21, RSD-26: focus the section's element at once, so that the next key finds it, and
  // scroll the deck only when the section is not fully visible where the deck is heading. The element
  // takes focus while collapsed too; only its body is inert. The browser's own scroll on focus could
  // move the deck away from the reveal offset.
  function focusSection(index: number): void {
    revealSection(index)
    adopt(sectionsRef.current[index].id)
    sectionElements()[index]?.focus({ preventScroll: true })
  }

  function revealSection(index: number, jump = false): void {
    const root = rootRef.current
    if (!root) return
    endKeyScroll()
    const { id } = sectionsRef.current[index]
    const heading = headingFor(root)
    const to = revealTarget(measures(), index, root.clientWidth, heading, spineWidth(root))
    if (to !== null) startReveal(root, id, to, jump)
    else if (revealing.current) revealing.current.focusedId = id
  }

  // The offset the deck will have once a reveal under way has ended; without one, its offset now.
  function headingFor(root: HTMLElement): number {
    const r = revealing.current
    if (r && !userScrolled(root, r)) return r.to
    stopReveal()
    return root.scrollLeft
  }

  // RSD-27: only a scroll that the user began after the reveal did ends it. An offset that changed
  // without that is what is left of an earlier scroll, or the browser clamping it to a new range.
  const userScrolled = (root: HTMLElement, r: Reveal): boolean =>
    r.userInput && root.scrollLeft !== r.lastLeft

  function noteUserInput(): void {
    if (revealing.current) revealing.current.userInput = true
  }

  // Trackpad momentum arrives as wheel events that go on without a gap, so a run of them counts as
  // begun when its first event came.
  function handleWheel(event: WheelEvent<HTMLElement>): void {
    const w = wheel.current
    if (event.timeStamp - w.last > WHEEL_GAP) w.began = event.timeStamp
    w.last = event.timeStamp
    const r = revealing.current
    if (r && w.began > r.startedAt) noteUserInput()
  }

  // The sections or the deck's width may have changed: sends a reveal under way to where its section
  // now belongs, from where the deck is now.
  function followLayout(): void {
    const root = rootRef.current
    const r = revealing.current
    if (!root || !r || userScrolled(root, r)) return
    const indexOf = (id: string): number => sectionsRef.current.findIndex((s) => s.id === id)
    const spine = spineWidth(root)
    const index = indexOf(r.id)
    const middle =
      index < 0 ? root.scrollLeft : revealScroll(measures(), index, root.clientWidth, spine)
    const focusedIndex = indexOf(r.focusedId)
    const to =
      (focusedIndex < 0
        ? null
        : revealTarget(measures(), focusedIndex, root.clientWidth, middle, spine)) ?? middle
    r.lastLeft = root.scrollLeft
    if (to === r.to) return
    r.from = root.scrollLeft
    r.to = to
    r.startedAt = performance.now()
  }

  function stopReveal(): void {
    if (revealing.current) cancelAnimationFrame(revealing.current.frame)
    revealing.current = null
  }

  // Replaces a reveal under way, going on from where that has come to.
  function startReveal(root: HTMLElement, id: string, to: number, jump: boolean): void {
    stopReveal()
    if (jump || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      root.scrollLeft = to
      place()
      return
    }
    revealing.current = {
      id,
      focusedId: id,
      from: root.scrollLeft,
      to,
      startedAt: performance.now(),
      lastLeft: root.scrollLeft,
      userInput: false,
      frame: requestAnimationFrame(stepReveal)
    }
  }

  // One frame of a reveal. It overrides what is left of a scroll begun before it, and so holds the
  // deck at the end until the wheel events of such a scroll have stopped.
  function stepReveal(now: number): void {
    const root = rootRef.current
    const r = revealing.current
    if (!root || !r) return
    if (userScrolled(root, r)) {
      revealing.current = null
      return
    }
    const { left, done } = revealMotion(r.from, r.to, now - r.startedAt)
    root.scrollLeft = left
    place()
    r.lastLeft = root.scrollLeft
    const leftover = wheel.current.began <= r.startedAt && now - wheel.current.last <= WHEEL_GAP
    if (done && !leftover) revealing.current = null
    else r.frame = requestAnimationFrame(stepReveal)
  }

  // Moves the deck to where a reveal under way ends, without waiting for its frames, which may not
  // come in a hidden window.
  function finishReveal(root: HTMLElement): void {
    if (!revealing.current) return
    const to = headingFor(root)
    stopReveal()
    root.scrollLeft = to
    place()
  }

  const contentOf = (section: HTMLElement): HTMLElement | null =>
    section.querySelector<HTMLElement>(':scope > .section-deck__body > .section-deck__content')

  function enterContent(section: HTMLElement): void {
    const content = contentOf(section)
    if (content) focusFirstTabbable(content)
  }

  const focusedElement = (): HTMLElement | undefined =>
    sectionElements().find((element) => element.dataset.id === currentId.current)

  useImperativeHandle(ref, () => ({
    enterContent: () => {
      // The section can be collapsed, and its content inert, until the reveal has ended.
      if (rootRef.current) finishReveal(rootRef.current)
      const section = focusedElement()
      if (section) enterContent(section)
    },
    leaveContent: () => {
      const section = focusedElement()
      if (section && contentOf(section)?.contains(document.activeElement)) {
        section.focus({ preventScroll: true })
      }
    },
    scrollBy: (direction) => {
      const root = rootRef.current
      if (!root) return
      finishReveal(root)
      endKeyScroll()
      const command = direction === 'left' ? 'scrollLeft' : 'scrollRight'
      root.scrollLeft += scrollDelta(command, SCROLL_STEP)
      place()
    }
  }))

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

  function endKeyScroll(): void {
    held.current.clear()
    stopKeyScroll()
  }

  function startKeyScroll(code: string, sign: number): void {
    const root = rootRef.current
    if (!root) return
    stopReveal()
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

  // RSD-31: taken on the way down, so that the content never sees it. Only the deck whose section
  // content is the innermost around the target acts; an outer one finds another deck's section there.
  // A key that an input method is using, such as Escape to cancel a composition, is the content's.
  function handleLeaveKey(event: KeyboardEvent<HTMLElement>): void {
    if (event.nativeEvent.isComposing) return
    if (!isLeaveChord(chordOf(event.nativeEvent), keymap)) return
    const content = (event.target as Element).closest('.section-deck__content')
    const section = content?.closest<HTMLElement>('.section-deck__section')
    if (!section || !sectionElements().includes(section)) return
    event.preventDefault()
    event.stopPropagation()
    section.focus({ preventScroll: true })
  }

  // RSD-14, RSD-15, RSD-21, RSD-30: these keys act only while a section element of this deck is the
  // target; any other key is left alone. A focus command acts on every key event. A scroll key's press starts the
  // motion, in its direction; a repeat of it is consumed and does nothing more.
  function handleDeckKey(event: KeyboardEvent<HTMLElement>): void {
    const index = sectionElements().indexOf(event.target as HTMLElement)
    if (index < 0) {
      noteUserInput()
      return
    }
    const command = resolveDeckCommand(chordOf(event.nativeEvent), keymap)
    if (command === null) {
      // The browser may scroll the deck for it.
      noteUserInput()
      return
    }
    // The key is the deck's even at either end of the range or of the sections.
    event.preventDefault()
    event.stopPropagation()
    if (command === 'focusPrevious' || command === 'focusNext') {
      const target = focusTarget(ids, ids[index], command === 'focusNext' ? 1 : -1, wrap)
      if (target !== null) focusSection(ids.indexOf(target))
      return
    }
    if (command === 'enterContent') {
      enterContent(event.target as HTMLElement)
      return
    }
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
    // The sections share one roving tab stop (RSD-19). With a `tabIndex` each also takes the focus of a
    // click on its plain content (RSD-25), so nothing here handles clicks.
    <div
      ref={rootRef}
      role="group"
      aria-label={label}
      className={className ? `section-deck ${className}` : 'section-deck'}
      data-testid="section-deck"
      onScroll={place}
      onWheelCapture={handleWheel}
      onPointerDownCapture={noteUserInput}
      onKeyDownCapture={handleLeaveKey}
      onKeyDown={handleDeckKey}
      onKeyUp={handleDeckKeyUp}
      onBlur={(event) => {
        // RSD-17: only a section element losing focus ends a keyboard scroll.
        if (sectionElements().includes(event.target)) endKeyScroll()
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
              ref={sectionRef}
              tabIndex={section.id === focusedId ? 0 : -1}
              data-normal-mode=""
              onFocus={() => adopt(section.id)}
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
                  onClick={() => focusSection(index)}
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
