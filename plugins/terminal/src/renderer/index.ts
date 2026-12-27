import type { RendererPlugin } from '@stoa/plugin-api/renderer'
import { terminalApi } from './terminalApi'
import { terminalSectionType } from './terminalSectionType'

const plugin: RendererPlugin = {
  id: 'terminal',
  activate: ({ channel }) => ({ sectionTypes: [terminalSectionType(terminalApi(channel))] })
}

export default plugin
