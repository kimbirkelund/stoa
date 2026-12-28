import type { MainPlugin } from '@stoa/plugin-api/main'

/** Answers a call with the text it is given, and emits that text as an event to the calling window. */
const plugin: MainPlugin = {
  id: 'echo',
  activate: (host) => {
    host.handle('echo', (client, text) => {
      host.emit(client, 'echoed', text)
      return text
    })
    return {}
  }
}

export default plugin
