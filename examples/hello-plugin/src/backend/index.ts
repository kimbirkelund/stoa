import type { BackendPlugin } from '@stoa/plugin-api/backend'

/** Answers the call `greet` with a greeting, and emits the event `greeted` to the calling window. */
const plugin: BackendPlugin = {
  id: 'hello',
  activate: (host) => {
    host.handle('greet', (client, name) => {
      // Arguments come from another process, so check them before use.
      if (typeof name !== 'string' || name === '') throw new Error('A name is required.')
      host.emit(client, 'greeted', `Greeted ${name}`)
      return `Hello, ${name}!`
    })
    return {}
  }
}

export default plugin
