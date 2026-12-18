import { useId, useLayoutEffect, useRef, type JSX, type KeyboardEvent, type ReactNode } from 'react'
import './TabControl.css'
import {
  chordOf,
  mergeKeymap,
  navigate,
  parseOrientation,
  regionInDirection,
  resolveCommand,
  selectionAfterClose,
  type Direction,
  type Keymap,
  type Orientation,
  type OuterTab,
  type Region,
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
  /** Called when a tab is selected by pointer or the `activate` command (RTC-2, RTC-4). */
  onSelect: (level: Level, id: string) => void
  /** Called to close a tab; a close button shows only when this is given (RTC-6). */
  onClose?: (level: Level, id: string) => void
  /** Called to add a tab; an add button shows only when this is given (RTC-7). */
  onAdd?: (level: Level) => void
}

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
  onAdd
}: TabControlProps): JSX.Element {
  const uid = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const outerRef = useRef<HTMLDivElement>(null)
  const innerRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const keyActivation = useRef(false)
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
    if (target) tabElement(region, target.id)?.focus()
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
        if (result.kind === 'tab') tabElement(lvl, row[result.index].id)?.focus()
        else moveToRegion(lvl, command, target)
        break
      }
      case 'first':
        if (row[0]) tabElement(lvl, row[0].id)?.focus()
        break
      case 'last':
        if (row.length > 0) tabElement(lvl, row[row.length - 1].id)?.focus()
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
    }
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
      >
        {row.map((tab) => {
          const isSelected = tab.id === selected[level]
          return (
            <div key={tab.id} role="presentation" className="tab-control__item">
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
                onPointerDown={() => {
                  keyActivation.current = false
                }}
                onClick={() => {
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
    </div>
  )
}

export default TabControl
