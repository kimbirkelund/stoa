import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { WORKSPACE_CHANNELS, type StoaApi } from '../shared/api'
import { PLUGIN_CHANNELS } from '../shared/pluginIpc'
import { TERMINAL_CHANNELS, type TerminalData, type TerminalExit } from '../shared/terminal'
import { PluginEvents } from './pluginEvents'

// Passes on what main pushes on a channel. The returned function removes exactly
// this listener; the IPC event itself never reaches the renderer.
function subscribe<T>(channel: string, listener: (event: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, event: T): void => listener(event)
  ipcRenderer.on(channel, handler)
  return () => {
    ipcRenderer.removeListener(channel, handler)
  }
}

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
  terminal: {
    create: (options) => ipcRenderer.invoke(TERMINAL_CHANNELS.create, options),
    write: (id, data) => ipcRenderer.send(TERMINAL_CHANNELS.write, id, data),
    resize: (id, cols, rows) => ipcRenderer.send(TERMINAL_CHANNELS.resize, id, cols, rows),
    kill: (id) => ipcRenderer.invoke(TERMINAL_CHANNELS.kill, id),
    onData: (listener) => subscribe<TerminalData>(TERMINAL_CHANNELS.data, listener),
    onExit: (listener) => subscribe<TerminalExit>(TERMINAL_CHANNELS.exit, listener)
  },
  plugins: {
    invoke: (pluginId, name, ...args) =>
      ipcRenderer.invoke(PLUGIN_CHANNELS.invoke, pluginId, name, args),
    send: (pluginId, name, ...args) => ipcRenderer.send(PLUGIN_CHANNELS.send, pluginId, name, args),
    on: (pluginId, name, listener) => pluginEvents.on(pluginId, name, listener)
  }
}

contextBridge.exposeInMainWorld('stoa', api)
