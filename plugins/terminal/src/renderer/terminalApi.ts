import type { PluginChannel } from '@stoa/plugin-api/renderer'
import type { TerminalApi, TerminalData, TerminalExit } from '../shared/terminal'

/** The sessions of the plugin's main half, reached through `channel`. */
export function terminalApi(channel: PluginChannel): TerminalApi {
  return {
    create: async (options) => {
      await channel.invoke('create', options)
    },
    write: (id, data) => channel.send('write', id, data),
    resize: (id, cols, rows) => channel.send('resize', id, cols, rows),
    kill: async (id) => {
      await channel.invoke('kill', id)
    },
    onData: (listener) => channel.on('data', (event) => listener(event as TerminalData)),
    onExit: (listener) => channel.on('exit', (event) => listener(event as TerminalExit))
  }
}
