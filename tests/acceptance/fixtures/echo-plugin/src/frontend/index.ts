import type { FrontendPlugin } from '@stoa/plugin-api/frontend'
import { echoContent } from './echoContent'

const plugin: FrontendPlugin = {
  id: 'echo',
  activate: ({ channel }) => ({
    sectionTypes: [
      { id: 'echo', label: 'echo', defaultWidth: 320, create: () => echoContent(channel) }
    ]
  })
}

export default plugin
