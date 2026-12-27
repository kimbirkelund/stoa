import {
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  type JSX,
  type ReactNode
} from 'react'
import './Workbench.css'
import type { OuterTab } from '../../../shared/tabs'
import { initialWorkbench, reduce, removedSectionIds } from '../../../shared/workbench'
import type { SectionContent, SectionType } from '@stoa/plugin-api/renderer'
import { SectionContents } from '../sections/sectionTypes'
import { SectionDeck, type DeckSection } from './SectionDeck'
import { TabControl } from './TabControl'

/** The id of the add section, which is not one of the inner tab's sections (RWB-8). */
const ADD_SECTION_ID = 'add'
const ADD_SECTION_WIDTH = 160

export type WorkbenchProps = {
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

// The body of an open workspace (RWB-1): the tab control with the selected inner tab's section deck
// in its panel. The rules live in shared/workbench.ts; this component only maps state to props and
// callbacks to actions, and keeps the sections' content, which comes from their types.
export function Workbench({ sectionTypes }: WorkbenchProps): JSX.Element {
  const [state, dispatch] = useReducer(reduce, undefined, initialWorkbench)
  const outer = state.outer.find((o) => o.id === state.selectedOuterId)
  const inner = outer?.inner.find((i) => i.id === outer.selectedInnerId)

  // RWB-18: content goes with its section, and all of it with the workbench.
  const [contents] = useState(() => new SectionContents())
  const previous = useRef(state)
  useEffect(() => {
    for (const id of removedSectionIds(previous.current, state)) contents.dispose(id)
    previous.current = state
  }, [contents, state])
  useEffect(() => () => contents.disposeAll(), [contents])

  // RWB-12: the shown tab takes focus, whatever had it before. The deck itself only moves focus that it
  // already has (RSD-29), and it is a new one for each inner tab. Its tab stop is its focused section.
  const root = useRef<HTMLDivElement>(null)
  const shownId = inner?.id ?? null
  useLayoutEffect(() => {
    const target =
      root.current?.querySelector<HTMLElement>('[data-normal-mode][tabindex="0"]') ??
      root.current?.querySelector<HTMLElement>('[role="tabpanel"]')
    target?.focus({ preventScroll: true })
  }, [shownId])

  const tabs: OuterTab[] = state.outer.map((o) => ({
    id: o.id,
    label: o.label,
    closable: true,
    tabs: o.inner.map((i) => ({ id: i.id, label: i.label, closable: true }))
  }))

  const sections: DeckSection[] = inner
    ? [
        ...inner.sections.map(({ type: typeId, ...section }) => {
          const type = sectionTypes.find((t) => t.id === typeId)
          const onRemove = (): void => dispatch({ type: 'removeSection', id: section.id })
          return {
            ...section,
            minWidth: type?.minWidth,
            content: type ? (
              <SectionBody
                sectionId={section.id}
                type={type}
                contents={contents}
                onRemove={onRemove}
              />
            ) : (
              <div className="workbench__placeholder">
                <p>Unknown section type: {typeId}</p>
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
                    dispatch({
                      type: 'addSection',
                      sectionType: type.id,
                      width: type.defaultWidth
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
    : []

  return (
    <div ref={root} className="workbench" data-testid="workbench">
      <TabControl
        className="workbench__tabs"
        tabs={tabs}
        selectedOuterId={state.selectedOuterId}
        selectedInnerId={outer?.selectedInnerId ?? null}
        outerLabel="Projects"
        innerLabel="Tabs"
        onSelect={(level, id) => dispatch({ type: 'select', level, id })}
        onClose={(level, id) => dispatch({ type: 'close', level, id })}
        onAdd={(level) => dispatch({ type: 'add', level })}
        onReorder={(level, id, toIndex) => dispatch({ type: 'reorder', level, id, toIndex })}
      >
        {inner ? (
          // Pin and resize reports for the add section find no section in the state: no effect.
          <SectionDeck
            key={inner.id}
            label="Sections"
            sections={sections}
            focusedId={inner.focusedSectionId ?? undefined}
            onFocusChange={(id) => dispatch({ type: 'focusSection', id })}
            onPinChange={(id, pinned) => dispatch({ type: 'pinSection', id, pinned })}
            onResize={(id, width) => dispatch({ type: 'resizeSection', id, width })}
          />
        ) : (
          <p className="workbench__hint">No tab selected. Add one with a “+” button above.</p>
        )}
      </TabControl>
    </div>
  )
}

export default Workbench
