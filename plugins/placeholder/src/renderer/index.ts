import type { RendererPlugin } from '@stoa/plugin-api/renderer'
import { placeholderSectionType } from './placeholderSectionType'

const plugin: RendererPlugin = {
  id: 'placeholder',
  activate: () => ({ sectionTypes: [placeholderSectionType] })
}

export default plugin
