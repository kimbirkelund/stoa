import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type JSX,
  type ReactNode
} from 'react'
import './Workbench.css'
import type { CommandsApi, LayoutApi } from '../../../shared/api'
import { findNode, removedSectionIds, type LayoutState } from '../../../shared/layout'
import type { SectionsNode } from '../../../shared/layoutTypes/sections'
import type { Level, OuterTab } from '../../../shared/tabs'
import type { SectionContent, SectionType } from '@stoa/plugin-api/frontend'
import { serveFrontendCommands } from '../commands/frontendCommands'
import { keepAddFocus, shownLayout, type AddFocus } from '../layout/shownLayout'
import { useLayout } from '../layout/useLayout'
import { SectionContents } from '../sections/sectionTypes'
import { SectionDeck, type DeckSection, type SectionDeckHandle } from './SectionDeck'
import { TabControl } from './TabControl'

/** The id of the add section, which is not in the layout (RWB-8); no node can have it. */
const ADD_SECTION_ID = '+add'
const ADD_SECTION_WIDTH = 160
/** For a section without a width whose type is not available. */
const UNKNOWN_TYPE_WIDTH = 320

export type WorkbenchProps = {
  /** The owner of the layout (RWB-22). */
  layoutSource: LayoutApi
  /** Asks for the commands that run in the window (RCM-21). */
  commandSource: CommandsApi
  /** The available section types, in the order of their "Add" buttons (RWB-14). */
  sectionTypes: readonly SectionType[]
}

type SectionBodyProps = {
  sectionId: string
  type: SectionType
  contents: SectionContents
  onRemove: () => void
}

// What a section of a known type shows: its content (RWB-15), created on first show (RWB-16).
// Creating can have side effects, so it waits for the commit: a discarded render creates nothing. The
// effect runs after every render, so content that was disposed under a mounted section, as StrictMode
// does by running the workbench's cleanup once extra, is created anew.
function SectionBody({ sectionId, type, contents, onRemove }: SectionBodyProps): ReactNode {
  const content = useSyncExternalStore(contents.subscribe, () => contents.peek(sectionId))
  useLayoutEffect(() => {
    contents.get(sectionId, type, { remove: onRemove })
  })
  return content && <ContentHost sectionId={sectionId} content={content} contents={contents} />
}

type ContentHostProps = {
  sectionId: string
  content: SectionContent
  contents: SectionContents
}

// The element that a section's content is attached to while the section is shown (RPL-7, RPL-8). The
// content fills it by whatever means it likes; nothing of it is known to React here.
function ContentHost({ sectionId, content, contents }: ContentHostProps): JSX.Element {
  const container = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (container.current) return contents.attach(sectionId, content, container.current)
  }, [sectionId, content, contents])
  return <div ref={container} className="workbench__content" />
}

// The body of an open workspace (RWB-1): the tab control with the shown `sections` node's deck in its
// panel. The rules live in shared/layout.ts and its layout types; this component only maps the layout to
// props and callbacks to operations. It keeps what is not in the layout: the sections' content, which
// comes from their types, and which add sections have focus.
export function Workbench({
  layoutSource,
  commandSource,
  sectionTypes
}: WorkbenchProps): JSX.Element {
  const { layout, mirror } = useLayout(layoutSource)
  const shown = layout && shownLayout(layout)
  const inner = shown?.inner
  const deck = shown?.deck

  // RWB-31: forgotten for good once the layout's own focused section changes.
  const [addFocus, setAddFocus] = useState<AddFocus>(() => new Map())
  const keptAddFocus = layout ? keepAddFocus(addFocus, layout) : addFocus
  if (keptAddFocus !== addFocus) setAddFocus(keptAddFocus)

  // RWB-18: content goes with its section, and all of it with the workbench.
  const [contents] = useState(() => new SectionContents())
  const previous = useRef<LayoutState | null>(null)
  useEffect(() => {
    if (previous.current && layout) {
      for (const id of removedSectionIds(previous.current, layout)) contents.dispose(id)
    }
    previous.current = layout
  }, [contents, layout])
  useEffect(() => () => contents.disposeAll(), [contents])

  // RWB-12: the shown tab takes focus, whatever had it before. The deck itself only moves focus that it
  // already has (RSD-29), and it is a new one for each `sections` node. Its tab stop is its focused section.
  const root = useRef<HTMLDivElement>(null)
  const shownId = shown ? (deck?.id ?? null) : undefined
  useLayoutEffect(() => {
    const target =
      root.current?.querySelector<HTMLElement>('[data-normal-mode][tabindex="0"]') ??
      root.current?.querySelector<HTMLElement>('[role="tabpanel"]')
    target?.focus({ preventScroll: true })
  }, [shownId])

  // A layout effect, so that no command can come between two subscriptions or find the deck before.
  const deckHandle = useRef<SectionDeckHandle>(null)
  const deckId = deck?.id
  useLayoutEffect(
    () => serveFrontendCommands(commandSource, { id: deckId, handle: deckHandle }),
    [commandSource, deckId]
  )
  // RCE-30: after the effect above, and not before the layout is known, as until then every command
  // would be answered with `not-shown`.
  const hasLayout = layout !== null
  useLayoutEffect(() => {
    if (hasLayout) commandSource.listening()
  }, [commandSource, hasLayout])

  if (!shown) {
    return (
      <div ref={root} className="workbench" data-testid="workbench">
        {layout && <p className="workbench__hint">This layout is not supported.</p>}
      </div>
    )
  }

  const { outer } = shown
  const tabs: OuterTab[] = outer.tabs.map((o) => ({
    id: o.node.id,
    label: o.title,
    closable: true,
    tabs: o.node.tabs.map((i) => ({ id: i.node.id, label: i.title, closable: true }))
  }))

  // Without a second row there is nothing to act on (RWB-2).
  const onRow = (level: Level, op: string, args: Record<string, unknown>): void => {
    const row = level === 'outer' ? outer : inner
    if (row) mirror.apply({ node: row.id, op, args })
  }

  const onFocusChange = (deckId: string, id: string): void => {
    if (id !== ADD_SECTION_ID) {
      setAddFocus((current) => {
        if (!current.has(deckId)) return current
        const left = new Map(current)
        left.delete(deckId)
        return left
      })
      mirror.apply({ node: deckId, op: 'focus', args: { child: id } })
      return
    }
    // The mirror can be ahead of what is rendered.
    const latest = mirror.getState()
    const node = latest && (findNode(latest, deckId) as SectionsNode | undefined)
    if (node) setAddFocus((current) => new Map(current).set(deckId, node.focusedId))
  }

  // The add section is not in the layout, so its pin toggle and resize handle do nothing.
  const onSection = (deckId: string, op: string, id: string, args = {}): void => {
    if (id !== ADD_SECTION_ID) mirror.apply({ node: deckId, op, args: { child: id, ...args } })
  }

  const deckSections = ({ id: deckId, sections }: SectionsNode): DeckSection[] => [
    ...sections.map(({ title, width, pinned, node }): DeckSection => {
      const type = sectionTypes.find((t) => t.id === node.type)
      const onRemove = (): void => onSection(deckId, 'remove', node.id)
      return {
        id: node.id,
        title,
        pinned,
        width: width ?? type?.defaultWidth ?? UNKNOWN_TYPE_WIDTH,
        minWidth: type?.minWidth,
        content: type ? (
          <SectionBody sectionId={node.id} type={type} contents={contents} onRemove={onRemove} />
        ) : (
          <div className="workbench__placeholder">
            <p>Unknown section type: {node.type}</p>
            <button type="button" className="workbench__button" onClick={onRemove}>
              Remove section
            </button>
          </div>
        )
      }
    }),
    {
      id: ADD_SECTION_ID,
      title: 'Add',
      width: ADD_SECTION_WIDTH,
      minWidth: ADD_SECTION_WIDTH,
      maxWidth: ADD_SECTION_WIDTH,
      content: (
        <div className="workbench__placeholder workbench__add">
          {sectionTypes.map((type) => (
            <button
              key={type.id}
              type="button"
              className="workbench__button"
              onClick={() =>
                mirror.apply({
                  node: deckId,
                  op: 'add',
                  args: { type: type.id, width: type.defaultWidth }
                })
              }
            >
              Add {type.label}
            </button>
          ))}
        </div>
      )
    }
  ]

  return (
    <div ref={root} className="workbench" data-testid="workbench">
      <TabControl
        className="workbench__tabs"
        tabs={tabs}
        selectedOuterId={outer.selectedId}
        selectedInnerId={inner?.selectedId ?? null}
        outerLabel="Projects"
        innerLabel="Tabs"
        onSelect={(level, id) => onRow(level, 'select', { child: id })}
        onClose={(level, id) => onRow(level, 'close', { child: id })}
        onAdd={(level) => onRow(level, 'add', {})}
        onReorder={(level, id, toIndex) => onRow(level, 'move', { child: id, index: toIndex })}
      >
        {deck ? (
          <SectionDeck
            key={deck.id}
            ref={deckHandle}
            label="Sections"
            sections={deckSections(deck)}
            focusedId={keptAddFocus.has(deck.id) ? ADD_SECTION_ID : (deck.focusedId ?? undefined)}
            onFocusChange={(id) => onFocusChange(deck.id, id)}
            onPinChange={(id, pinned) => onSection(deck.id, 'pin', id, { pinned })}
            onResize={(id, width) => onSection(deck.id, 'resize', id, { width })}
          />
        ) : (
          <p className="workbench__hint">No tab selected. Add one with a “+” button above.</p>
        )}
      </TabControl>
    </div>
  )
}

export default Workbench
