import { useLayoutEffect, useReducer, useRef, type JSX } from 'react'
import './Workbench.css'
import type { OuterTab } from '../../../shared/tabs'
import { initialWorkbench, reduce } from '../../../shared/workbench'
import { SectionDeck, type DeckSection } from './SectionDeck'
import { TabControl } from './TabControl'

/** The id of the add section, which is not one of the inner tab's sections (RWB-8). */
const ADD_SECTION_ID = 'add'
const ADD_SECTION_WIDTH = 160

// The body of an open workspace (RWB-1): the tab control with the selected inner tab's section deck
// in its panel. The rules live in shared/workbench.ts; this component only maps state to props and
// callbacks to actions. The content is placeholder.
export function Workbench(): JSX.Element {
  const [state, dispatch] = useReducer(reduce, undefined, initialWorkbench)
  const outer = state.outer.find((o) => o.id === state.selectedOuterId)
  const inner = outer?.inner.find((i) => i.id === outer.selectedInnerId)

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
        ...inner.sections.map((section) => ({
          ...section,
          content: (
            <div className="workbench__placeholder">
              <p>Placeholder content for {section.title}</p>
              <button
                type="button"
                className="workbench__button"
                onClick={() => dispatch({ type: 'removeSection', id: section.id })}
              >
                Remove section
              </button>
            </div>
          )
        })),
        {
          id: ADD_SECTION_ID,
          title: 'Add',
          width: ADD_SECTION_WIDTH,
          minWidth: ADD_SECTION_WIDTH,
          maxWidth: ADD_SECTION_WIDTH,
          content: (
            <div className="workbench__placeholder">
              <button
                type="button"
                className="workbench__button"
                onClick={() => dispatch({ type: 'addSection' })}
              >
                Add section
              </button>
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
