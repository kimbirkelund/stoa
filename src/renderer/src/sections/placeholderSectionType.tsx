import { PLACEHOLDER_TYPE_ID, PLACEHOLDER_WIDTH } from '../../../shared/workbench'
import type { SectionType } from '@stoa/plugin-api/renderer'

/** A section with a line of text and nothing behind it. The initial sections have this type (RWB-11). */
export const placeholderSectionType: SectionType = {
  id: PLACEHOLDER_TYPE_ID,
  label: 'placeholder',
  defaultWidth: PLACEHOLDER_WIDTH,
  create: () => ({
    render: ({ onRemove }) => (
      <div className="workbench__placeholder">
        <p>Placeholder content</p>
        <button type="button" className="workbench__button" onClick={onRemove}>
          Remove section
        </button>
      </div>
    ),
    dispose: () => {}
  })
}
