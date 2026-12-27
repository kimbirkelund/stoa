import type { PluginChannel } from '@stoa/plugin-api/renderer'
import { unwrapReply, type PluginBridge } from '../../../shared/pluginIpc'

/** The channel for the renderer half of one plugin: the bridge, bound to the plugin's id (RPL-11). */
export function pluginChannel(bridge: PluginBridge, pluginId: string): PluginChannel {
  return {
    // Async, so that a throw by the bridge rejects too (RPL-26).
    invoke: async (name, ...args) => unwrapReply(await bridge.invoke(pluginId, name, ...args)),
    send: (name, ...args) => bridge.send(pluginId, name, ...args),
    on: (name, listener) => bridge.on(pluginId, name, listener)
  }
}
