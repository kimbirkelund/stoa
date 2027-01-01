import type { FrontendPlugin } from '@stoa/plugin-api/frontend'
import { placeholderSectionType } from './placeholderSectionType'

const plugin: FrontendPlugin = {
  id: 'placeholder',
  activate: () => ({ sectionTypes: [placeholderSectionType] })
}

export default plugin
