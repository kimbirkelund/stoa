import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode
} from 'react'
import './TabControl.css'
import {
  chordOf,
  dropIndex,
  dropTarget,
  mergeKeymap,
  navigate,
  parseOrientation,
  regionInDirection,
  reorderTarget,
  resolveCommand,
  selectionAfterClose,
  type Direction,
  type AxisRect,
  type Keymap,
  type Orientation,
  type OuterTab,
  type Region,
  type TabCommand,
  type TabNode
} from '../../../shared/tabs'

type Level = 'outer' | 'inner'
type RegionId = Level | 'panel'

export type TabControlProps = {
  /** The outer tabs; each owns the inner row shown while it is selected (RTC-1). */
  tabs: OuterTab[]
  /** Id of the selected outer tab, or null (RTC-2). */
  selectedOuterId: string | null
  /** Id of the selected inner tab of the selected outer tab, or null (RTC-2). */
  selectedInnerId: string | null
  /** Accessible name of the outer row (RTC-12). */
  outerLabel: string
  /** Accessible name of the inner row (RTC-12). */
  innerLabel: string
  /** Overrides merged over the default keymap per command; an empty array disables (RTC-8). */
  keymap?: Partial<Keymap>
  /** Extra class on the root, for consumer layout and theming (RTC-10, RTC-11). */
  className?: string
  /** Content of the panel. */
  children?: ReactNode
  /**
   * Called when a tab is selected: by pointer, by the `activate` command, or by a movement command
   * that lands on a tab that is not selected (RTC-2, RTC-4).
   */
  onSelect: (level: Level, id: string) => void
  /** Called to close a tab; a close button shows only when this is given (RTC-6). */
  onClose?: (level: Level, id: string) => void
  /** Called to add a tab; an add button shows only when this is given (RTC-7). */
  onAdd?: (level: Level) => void
  /**
   * Called to move a tab to `toIndex` within its row, the index `moveItem` expects; reordering by
   * key and by drag is enabled only when this is given (RTC-14, RTC-15).
   */
  onReorder?: (level: Level, id: string, toIndex: number) => void
  /** Text announced after a move; `position` is 1-based (RTC-18). */
  announceMove?: (label: string, position: number, total: number) => string
}

const defaultAnnounceMove = (label: string, position: number, total: number): string =>
  `Moved ${label} to position ${position} of ${total}`

const MOVES: Partial<Record<TabCommand, Direction>> = {
  moveLeft: 'left',
  moveRight: 'right',
  moveUp: 'up',
  moveDown: 'down'
}

/** Pointer travel from the press, in px, before a press on a tab becomes a drag (RTC-15). */
const DRAG_THRESHOLD = 4

type Press = { level: Level; id: string; x: number; y: number; dragging: boolean }
type Drag = { level: Level; id: string; toIndex: number | null; indicator: number }
/** A reported move awaiting the parent; `order` is the row's id order when it was reported. */
type Pending = { level: Level; id: string; toIndex: number; order: string }

const orderKey = (row: readonly TabNode[]): string => JSON.stringify(row.map((t) => t.id))

const DIRECTIONS: readonly string[] = ['left', 'right', 'up', 'down']

// Presentational two-level tab control (RTC-1..RTC-13). The parent owns all state; keys are
// resolved only through the keymap; orientation is read from CSS custom properties.
export function TabControl({
  tabs,
  selectedOuterId,
  selectedInnerId,
  outerLabel,
  innerLabel,
  keymap,
  className,
  children,
  onSelect,
  onClose,
  onAdd,
  onReorder,
  announceMove = defaultAnnounceMove
}: TabControlProps): JSX.Element {
  const uid = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const outerRef = useRef<HTMLDivElement>(null)
  const innerRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const keyActivation = useRef(false)
  const press = useRef<Press | null>(null)
  const suppressClick = useRef(false)
  const pendingMove = useRef<Pending | null>(null)
  const announcerRef = useRef<HTMLDivElement>(null)
  const [drag, setDragState] = useState<Drag | null>(null)
  // The latest drag, readable by a pointerup that arrives before React re-renders.
  const dragRef = useRef<Drag | null>(null)
  const setDrag = (next: Drag | null): void => {
    dragRef.current = next
    setDragState(next)
  }
  const innerTabs = tabs.find((t) => t.id === selectedOuterId)?.tabs ?? []
  const rows: Record<Level, readonly TabNode[]> = { outer: tabs, inner: innerTabs }
  const selected: Record<Level, string | null> = { outer: selectedOuterId, inner: selectedInnerId }
  const hasInnerSelected = innerTabs.some((t) => t.id === selectedInnerId)
  const labelLevel: Level = hasInnerSelected ? 'inner' : 'outer'
  const tabId = (level: Level, id: string): string => `${uid}-${level}-${id}`
  const panelId = `${uid}-panel`

  function readOrientations(): Record<Level, Orientation> {
    const style = getComputedStyle(rootRef.current as HTMLElement)
    return {
      outer: parseOrientation(style.getPropertyValue('--tab-control-outer-orientation')),
      inner: parseOrientation(style.getPropertyValue('--tab-control-inner-orientation'))
    }
  }

  // RTC-9: read on every render and write straight to the DOM, so aria-orientation follows the
  // stylesheet without a state round trip.
  useLayoutEffect(() => {
    const next = readOrientations()
    outerRef.current?.setAttribute('aria-orientation', next.outer)
    innerRef.current?.setAttribute('aria-orientation', next.inner)
  })

  // RTC-17, RTC-18: a reported move waits, across unrelated renders, until its row's order changes,
  // so a parent may apply it later. Then only if the row shows the move is the moved tab refocused
  // and the move announced; a parent that ignores or alters it gets neither. A newer move or a
  // pointerdown replaces it.
  useLayoutEffect(() => {
    const pending = pendingMove.current
    if (pending === null) return
    const row = rows[pending.level]
    if (orderKey(row) === pending.order) return
    pendingMove.current = null
    const tab = row[pending.toIndex]
    if (tab?.id !== pending.id) return
    const el = tabElement(pending.level, pending.id)
    if (el && document.activeElement !== el) el.focus()
    // A fresh node each time, so an identical message is announced again.
    const message = document.createElement('span')
    message.textContent = announceMove(tab.label, pending.toIndex + 1, row.length)
    announcerRef.current?.replaceChildren(message)
  })

  // A drag ends when its tab leaves the row (removed by the parent, or the inner row swapped).
  useLayoutEffect(() => {
    const p = press.current
    if (p !== null && !rows[p.level].some((t) => t.id === p.id)) cancelDrag()
  })

  // RTC-16: Escape cancels a drag wherever focus is; it is fixed, not a keymap command. The capture
  // listener swallows Escape only while a drag is active, by design; otherwise it is not attached.
  const dragActive = drag !== null
  useEffect(() => {
    if (!dragActive) return
    const onKey = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      // Same as cancelDrag, through refs and the state setter only, so the effect has no deps.
      if (press.current?.dragging) suppressClick.current = true
      press.current = null
      dragRef.current = null
      setDragState(null)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [dragActive])

  function tabElement(level: Level, id: string): HTMLElement | null {
    return (
      rootRef.current?.querySelector<HTMLElement>(`[id="${CSS.escape(tabId(level, id))}"]`) ?? null
    )
  }

  function enter(region: RegionId): void {
    if (region === 'panel') {
      panelRef.current?.focus()
      return
    }
    const row = rows[region]
    const target = row.find((t) => t.id === selected[region]) ?? row[0]
    if (target) focusTab(region, target.id)
  }

  // A movement command lands on a tab: focus it first, then report it when it is not selected
  // (RTC-4). The parent re-rendering the inner row leaves focus where it is.
  function focusTab(level: Level, id: string): void {
    tabElement(level, id)?.focus()
    if (selected[level] !== id) onSelect(level, id)
  }

  function regionRects(): Region[] {
    const out: Region[] = []
    const add = (id: RegionId, el: HTMLElement | null): void => {
      if (el) out.push({ id, rect: el.getBoundingClientRect() })
    }
    add('outer', outerRef.current)
    add('inner', innerRef.current)
    add('panel', panelRef.current)
    return out
  }

  // The source rectangle is the row's extent along the movement axis and the focused tab's extent
  // across it, so a stretched row still leads to the region beside the tab; the panel uses its own.
  function moveToRegion(from: RegionId, direction: Direction, tab?: HTMLElement): void {
    const all = regionRects()
    const region = all.find((r) => r.id === from)
    if (!region) return
    let rect = region.rect
    if (tab) {
      const t = tab.getBoundingClientRect()
      rect =
        direction === 'left' || direction === 'right'
          ? { left: rect.left, right: rect.right, top: t.top, bottom: t.bottom }
          : { top: rect.top, bottom: rect.bottom, left: t.left, right: t.right }
    }
    const source = { id: from, rect }
    const candidates = all.filter(
      (r) => r.id !== from && (r.id === 'panel' || rows[r.id as Level].length > 0)
    )
    const target = regionInDirection(source.rect, candidates, direction)
    if (target) enter(target.id as RegionId)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const target = event.target as HTMLElement
    const panel = panelRef.current
    const onPanel = target === panel
    const level = target.dataset.level as Level | undefined
    const isTab = target.getAttribute('role') === 'tab' && level !== undefined
    if (!onPanel && !isTab) return
    // RTC-5: a control nested in the panel handles its own keys.
    if (target.closest('.tab-control') !== rootRef.current) return
    // A native button turns Enter/Space into a click; only the keymap may select by key (RTC-8).
    if (isTab && (event.key === 'Enter' || event.key === ' ')) keyActivation.current = true

    const command = resolveCommand(
      keymap === undefined ? mergeKeymap() : mergeKeymap(keymap),
      chordOf(event.nativeEvent)
    )
    if (command === null) return
    // Reordering is opt-in (RTC-14): without onReorder a move chord is left alone.
    const move = MOVES[command]
    if (move !== undefined && (onReorder === undefined || !isTab)) return
    const isDirection = DIRECTIONS.includes(command)
    if (onPanel && !isDirection) return
    event.preventDefault()

    if (onPanel) {
      moveToRegion('panel', command as Direction)
      return
    }
    const lvl = level as Level
    const row = rows[lvl]
    const id = target.dataset.id as string
    const index = row.findIndex((t) => t.id === id)

    switch (command) {
      case 'left':
      case 'right':
      case 'up':
      case 'down': {
        const orientation = readOrientations()[lvl]
        const result = navigate(command, orientation, index, row.length)
        if (result.kind === 'tab') focusTab(lvl, row[result.index].id)
        else moveToRegion(lvl, command, target)
        break
      }
      case 'first':
        if (row[0]) focusTab(lvl, row[0].id)
        break
      case 'last':
        if (row.length > 0) focusTab(lvl, row[row.length - 1].id)
        break
      case 'activate':
        onSelect(lvl, id)
        break
      case 'close':
        if (onClose && row[index]?.closable) closeTab(lvl, id)
        break
      case 'add':
        onAdd?.(lvl)
        break
      case 'moveLeft':
      case 'moveRight':
      case 'moveUp':
      case 'moveDown': {
        if (move === undefined) break
        const toIndex = reorderTarget(
          row.map((t) => t.id),
          id,
          move,
          readOrientations()[lvl]
        )
        if (toIndex !== null) reorder(lvl, id, toIndex)
        break
      }
    }
  }

  function reorder(level: Level, id: string, toIndex: number): void {
    if (!onReorder || !rows[level].some((t) => t.id === id)) return
    pendingMove.current = { level, id, toIndex, order: orderKey(rows[level]) }
    onReorder(level, id, toIndex)
  }

  // Rectangles of the row's items along its axis, in row order, the dragged one included.
  function measure(
    level: Level
  ): { rects: AxisRect[]; list: HTMLElement; orientation: Orientation } | null {
    const list = (level === 'outer' ? outerRef : innerRef).current
    if (!list) return null
    const orientation = readOrientations()[level]
    const horizontal = orientation === 'horizontal'
    const rects: AxisRect[] = []
    for (const tab of rows[level]) {
      const r = tabElement(level, tab.id)?.parentElement?.getBoundingClientRect()
      // Gaps index the row, so a missing item makes the measurement unusable.
      if (!r) return null
      rects.push(horizontal ? { start: r.left, size: r.width } : { start: r.top, size: r.height })
    }
    return { rects, list, orientation }
  }

  // The drop for the pointer's position: the final index (null when unchanged) and the indicator's
  // offset within the row.
  function locate(level: Level, id: string, event: PointerEvent<HTMLElement>): Drag | null {
    const m = measure(level)
    const from = rows[level].findIndex((t) => t.id === id)
    if (!m || from < 0) return null
    const horizontal = m.orientation === 'horizontal'
    const pointer = horizontal ? event.clientX : event.clientY
    const gap = dropIndex(m.rects, pointer, m.orientation)
    const toIndex = dropTarget(gap, from)
    const listRect = m.list.getBoundingClientRect()
    const at = m.rects[gap]
    const last = m.rects[m.rects.length - 1]
    const edge = at
      ? at.start
      : last
        ? last.start + last.size
        : horizontal
          ? listRect.left
          : listRect.top
    const indicator = horizontal
      ? edge - listRect.left + m.list.scrollLeft
      : edge - listRect.top + m.list.scrollTop
    return { level, id, toIndex, indicator }
  }

  function updateDrag(level: Level, id: string, event: PointerEvent<HTMLElement>): void {
    const next = locate(level, id, event)
    if (next) setDrag(next)
    else cancelDrag()
  }

  function cancelDrag(): void {
    if (press.current?.dragging) suppressClick.current = true
    press.current = null
    setDrag(null)
  }

  function handlePointerDown(level: Level, id: string, event: PointerEvent<HTMLElement>): void {
    keyActivation.current = false
    suppressClick.current = false
    pendingMove.current = null
    press.current =
      onReorder && event.button === 0
        ? { level, id, x: event.clientX, y: event.clientY, dragging: false }
        : null
  }

  // Move, up, cancel and lost capture are handled on the row: under capture they arrive retargeted to
  // the pressed tab and bubble here, and without it (synthetic input) from whatever lies under the
  // pointer in the row.
  function handlePointerMove(level: Level, event: PointerEvent<HTMLElement>): void {
    const p = press.current
    if (!p || p.level !== level) return
    // The release happened where the row could not see it (outside it, before capture): no button
    // is held any more, so the press is over and must not turn into a drag.
    if ((event.buttons & 1) === 0) {
      cancelDrag()
      return
    }
    const id = p.id
    if (!p.dragging) {
      if (Math.hypot(event.clientX - p.x, event.clientY - p.y) < DRAG_THRESHOLD) return
      p.dragging = true
      try {
        tabElement(level, id)?.setPointerCapture(event.pointerId)
      } catch {
        // The pointer may already be gone; the drag still follows the events that arrive.
      }
    }
    updateDrag(level, id, event)
  }

  function handlePointerUp(level: Level, event: PointerEvent<HTMLElement>): void {
    const p = press.current
    if (!p || p.level !== level) return
    const id = p.id
    const active = dragRef.current !== null
    press.current = null
    if (!p.dragging || !active) {
      if (p?.dragging) suppressClick.current = true
      setDrag(null)
      return
    }
    suppressClick.current = true
    setDrag(null)
    // Recomputed from the release itself, against the row as it is now.
    const drop = locate(level, id, event)
    tabElement(level, id)?.focus()
    if (drop?.toIndex != null) reorder(level, id, drop.toIndex)
  }

  function closeTab(level: Level, id: string): void {
    const item = tabElement(level, id)?.parentElement
    const held = item?.contains(document.activeElement) === true
    if (held) {
      const next = selectionAfterClose(
        rows[level].map((t) => t.id),
        id
      )
      if (next !== null) tabElement(level, next)?.focus()
    }
    onClose?.(level, id)
  }

  function handleFocus(event: React.FocusEvent<HTMLDivElement>): void {
    const target = event.target as HTMLElement
    if (target.getAttribute('role') === 'tab') {
      target.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
  }

  function renderRow(level: Level, ref: React.RefObject<HTMLDivElement | null>): JSX.Element {
    const row = rows[level]
    const stop = row.find((t) => t.id === selected[level]) ?? row[0]
    const label = level === 'outer' ? outerLabel : innerLabel
    return (
      <div
        ref={ref}
        role="tablist"
        aria-label={label}
        className={`tab-control__list tab-control__list--${level}`}
        onPointerMove={(event) => handlePointerMove(level, event)}
        onPointerUp={(event) => handlePointerUp(level, event)}
        onPointerCancel={cancelDrag}
        onLostPointerCapture={cancelDrag}
      >
        {row.map((tab) => {
          const isSelected = tab.id === selected[level]
          const dragging = drag?.level === level && drag.id === tab.id
          return (
            <div
              key={tab.id}
              role="presentation"
              className="tab-control__item"
              data-dragging={dragging ? 'true' : undefined}
            >
              <button
                type="button"
                role="tab"
                id={tabId(level, tab.id)}
                className="tab-control__tab"
                data-level={level}
                data-id={tab.id}
                aria-selected={isSelected}
                aria-controls={panelId}
                tabIndex={tab === stop ? 0 : -1}
                onPointerDown={(event) => handlePointerDown(level, tab.id, event)}
                onClick={() => {
                  // A drag that ended or was cancelled on this tab is not a click (RTC-15).
                  if (suppressClick.current) {
                    suppressClick.current = false
                    return
                  }
                  if (!keyActivation.current) onSelect(level, tab.id)
                }}
              >
                {tab.label}
              </button>
              {tab.closable && onClose ? (
                <button
                  type="button"
                  className="tab-control__close"
                  tabIndex={-1}
                  aria-label={`Close ${tab.label}`}
                  onClick={() => closeTab(level, tab.id)}
                >
                  <span aria-hidden="true">×</span>
                </button>
              ) : null}
            </div>
          )
        })}
        {onAdd ? (
          <button
            type="button"
            className="tab-control__add"
            aria-label={`Add tab to ${label}`}
            onClick={() => onAdd(level)}
          >
            <span aria-hidden="true">+</span>
          </button>
        ) : null}
        {drag?.level === level ? (
          <div
            className="tab-control__drop-indicator"
            aria-hidden="true"
            style={{ ['--_tab-control-drop-offset' as string]: `${drag.indicator}px` }}
          />
        ) : null}
      </div>
    )
  }

  const labelledBy = (() => {
    const id = labelLevel === 'inner' ? selectedInnerId : selectedOuterId
    const known = rows[labelLevel].some((t) => t.id === id)
    return known && id !== null ? tabId(labelLevel, id) : undefined
  })()

  return (
    <div
      ref={rootRef}
      className={className ? `tab-control ${className}` : 'tab-control'}
      data-testid="tab-control"
      onKeyDown={handleKeyDown}
      onKeyUp={() => {
        // Space clicks after keyup, so clear once that click has been dispatched.
        setTimeout(() => {
          keyActivation.current = false
        })
      }}
      onBlur={() => {
        keyActivation.current = false
      }}
      onFocus={handleFocus}
    >
      {renderRow('outer', outerRef)}
      {renderRow('inner', innerRef)}
      <div
        ref={panelRef}
        id={panelId}
        role="tabpanel"
        tabIndex={-1}
        aria-labelledby={labelledBy}
        className="tab-control__panel"
      >
        {children}
      </div>
      <div ref={announcerRef} className="tab-control__announcer" aria-live="polite" />
    </div>
  )
}

export default TabControl
