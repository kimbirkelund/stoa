import { reactContent } from '@stoa/plugin-api/react'
import type { SectionType } from '@stoa/plugin-api/renderer'
import './placeholderSection.css'

/** A section with a line of text and nothing behind it. The initial sections have this type (RWB-11). */
export const placeholderSectionType: SectionType = {
  id: 'placeholder',
  label: 'placeholder',
  defaultWidth: 320,
  create: (_sectionId, { remove }) =>
    reactContent(() => (
      <div className="placeholder-section">
        <p>Placeholder content</p>
        <button type="button" className="placeholder-section__button" onClick={remove}>
          Remove section
        </button>
      </div>
    ))
}
