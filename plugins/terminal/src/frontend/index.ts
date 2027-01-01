import type { FrontendPlugin } from '@stoa/plugin-api/frontend'
import { terminalApi } from './terminalApi'
import { terminalSectionType } from './terminalSectionType'

const plugin: FrontendPlugin = {
  id: 'terminal',
  activate: ({ channel }) => ({ sectionTypes: [terminalSectionType(terminalApi(channel))] })
}

export default plugin
