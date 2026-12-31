import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { LAYOUT_CHANNELS, WORKSPACE_CHANNELS, type StoaApi } from '../shared/api'
import type { LayoutState } from '../shared/layout'
import { PLUGIN_CHANNELS } from '../shared/pluginIpc'
import { PluginEvents } from './pluginEvents'

// One IPC listener for the events of all plugins, whatever they are.
const pluginEvents = new PluginEvents()
ipcRenderer.on(PLUGIN_CHANNELS.event, (_event, pluginId: string, name: string, args: unknown[]) =>
  pluginEvents.deliver(pluginId, name, args)
)

// Numbers the layout operations of this page (RWB-27). It is counted here because the preload lives
// as long as the page, and the main process starts again from 0 for each new page.
let lastLayoutSeq = 0

// Expose a narrow, typed API to the renderer. The renderer never
// touches ipcRenderer or Node directly — it only sees `window.stoa`.
const api: StoaApi = {
  initialWorkspace: () => ipcRenderer.invoke(WORKSPACE_CHANNELS.initial),
  listWorkspaces: () => ipcRenderer.invoke(WORKSPACE_CHANNELS.list),
  createWorkspace: (name) => ipcRenderer.invoke(WORKSPACE_CHANNELS.create, name),
  openWorkspace: (name) => ipcRenderer.invoke(WORKSPACE_CHANNELS.open, name),
  layout: {
    get: () => ipcRenderer.invoke(LAYOUT_CHANNELS.get),
    apply: (envelope) => {
      const seq = ++lastLayoutSeq
      ipcRenderer.send(LAYOUT_CHANNELS.apply, envelope, seq)
      return seq
    },
    subscribe: (listener) => {
      const onChanged = (_event: IpcRendererEvent, state: LayoutState, seq: number) =>
        listener(state, seq)
      ipcRenderer.on(LAYOUT_CHANNELS.changed, onChanged)
      return () => {
        ipcRenderer.removeListener(LAYOUT_CHANNELS.changed, onChanged)
      }
    }
  },
  plugins: {
    list: () => ipcRenderer.invoke(PLUGIN_CHANNELS.list),
    invoke: (pluginId, name, ...args) =>
      ipcRenderer.invoke(PLUGIN_CHANNELS.invoke, pluginId, name, args),
    send: (pluginId, name, ...args) => ipcRenderer.send(PLUGIN_CHANNELS.send, pluginId, name, args),
    on: (pluginId, name, listener) => pluginEvents.on(pluginId, name, listener)
  }
}

contextBridge.exposeInMainWorld('stoa', api)
