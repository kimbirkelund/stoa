import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { WORKSPACE_CHANNELS, type StoaApi } from '../shared/api'
import { TERMINAL_CHANNELS, type TerminalData, type TerminalExit } from '../shared/terminal'

// Passes on what main pushes on a channel. The returned function removes exactly
// this listener; the IPC event itself never reaches the renderer.
function subscribe<T>(channel: string, listener: (event: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, event: T): void => listener(event)
  ipcRenderer.on(channel, handler)
  return () => {
    ipcRenderer.removeListener(channel, handler)
  }
}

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
  }
}

contextBridge.exposeInMainWorld('stoa', api)
