import type { RendererPlugin } from '@stoa/plugin-api/renderer'
import { echoContent } from './echoContent'

const plugin: RendererPlugin = {
  id: 'echo',
  activate: ({ channel }) => ({
    sectionTypes: [
      { id: 'echo', label: 'echo', defaultWidth: 320, create: () => echoContent(channel) }
    ]
  })
}

export default plugin
