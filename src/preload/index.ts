import { contextBridge, ipcRenderer } from 'electron'
import { WORKSPACE_CHANNELS, type StoaApi } from '../shared/api'
import { PLUGIN_CHANNELS } from '../shared/pluginIpc'
import { PluginEvents } from './pluginEvents'

// One IPC listener for the events of all plugins, whatever they are.
const pluginEvents = new PluginEvents()
ipcRenderer.on(PLUGIN_CHANNELS.event, (_event, pluginId: string, name: string, args: unknown[]) =>
  pluginEvents.deliver(pluginId, name, args)
)

// Expose a narrow, typed API to the renderer. The renderer never
// touches ipcRenderer or Node directly — it only sees `window.stoa`.
const api: StoaApi = {
  initialWorkspace: () => ipcRenderer.invoke(WORKSPACE_CHANNELS.initial),
  listWorkspaces: () => ipcRenderer.invoke(WORKSPACE_CHANNELS.list),
  createWorkspace: (name) => ipcRenderer.invoke(WORKSPACE_CHANNELS.create, name),
  openWorkspace: (name) => ipcRenderer.invoke(WORKSPACE_CHANNELS.open, name),
  plugins: {
    list: () => ipcRenderer.invoke(PLUGIN_CHANNELS.list),
    invoke: (pluginId, name, ...args) =>
      ipcRenderer.invoke(PLUGIN_CHANNELS.invoke, pluginId, name, args),
    send: (pluginId, name, ...args) => ipcRenderer.send(PLUGIN_CHANNELS.send, pluginId, name, args),
    on: (pluginId, name, listener) => pluginEvents.on(pluginId, name, listener)
  }
}

contextBridge.exposeInMainWorld('stoa', api)
