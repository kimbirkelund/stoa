import { app, BrowserWindow, ipcMain, webContents, type WebContents } from 'electron'
import { join } from 'path'
import { WORKSPACE_CHANNELS } from '../shared/api'
import type { ClientId } from '@stoa/plugin-api/shared'
import { checkedHalves } from '../shared/builtinPlugin'
import { PLUGIN_CHANNELS, parsePluginCall, toReply } from '../shared/pluginIpc'
import { TERMINAL_CHANNELS, type TerminalSpawnOptions } from '../shared/terminal'
import type { Workspace } from '../shared/workspace'
import { listWorkspaceNames, createWorkspace, readWorkspace } from './workspaces'
import { workspaceNameFromArgv } from './cli'
import { createPty } from './pty'
import { TerminalSessions } from './terminals'
import { builtinPlugins } from './builtinPlugins'
import { PluginRouter } from './pluginRouter'
import { QuitHold } from './quitHold'

// Workspace IPC (RWS-1/3/4, RWL-1/2). Handlers reject on invalid/duplicate/
// unopenable so the renderer can degrade gracefully.

// RWS-1: resolve the command-line workspace once. If a name was given but cannot
// be opened, fall back to null (→ launcher); informing the user is RWS-4.
ipcMain.handle(WORKSPACE_CHANNELS.initial, async (): Promise<Workspace | null> => {
  const name = workspaceNameFromArgv(process.argv)
  if (name === null) return null
  try {
    return await readWorkspace(name)
  } catch {
    return null
  }
})
ipcMain.handle(WORKSPACE_CHANNELS.list, () => listWorkspaceNames())
ipcMain.handle(WORKSPACE_CHANNELS.create, (_event, name: string) => createWorkspace(name))
ipcMain.handle(WORKSPACE_CHANNELS.open, (_event, name: string) => readWorkspace(name))

// Terminal IPC (RTM-*). A session is owned by the web contents that created it:
// that is where its output and exit go (RTM-6/11), unless it is gone.
const terminals = new TerminalSessions(createPty, {
  onData: (ownerId, event) => webContents.fromId(ownerId)?.send(TERMINAL_CHANNELS.data, event),
  onExit: (ownerId, event) => webContents.fromId(ownerId)?.send(TERMINAL_CHANNELS.exit, event)
})

// RTM-12: end a window's sessions when it is closed. Listens once per web contents.
const terminalOwners = new WeakSet<WebContents>()
function endTerminalsWith(owner: WebContents): void {
  if (terminalOwners.has(owner)) return
  terminalOwners.add(owner)
  const ownerId = owner.id
  owner.once('destroyed', () => terminals.killOwner(ownerId))
}

ipcMain.handle(TERMINAL_CHANNELS.create, (event, options: TerminalSpawnOptions) => {
  endTerminalsWith(event.sender)
  return terminals.create(event.sender.id, options)
})
ipcMain.on(TERMINAL_CHANNELS.write, (_event, id: string, data: string) => terminals.write(id, data))
ipcMain.on(TERMINAL_CHANNELS.resize, (_event, id: string, cols: number, rows: number) =>
  terminals.resize(id, cols, rows)
)
ipcMain.handle(TERMINAL_CHANNELS.kill, (_event, id: string) => terminals.kill(id))

// Plugin IPC (RPL-11..18). Every window is a client of the plugins from its
// creation until its web contents are destroyed, whether or not it uses them.
const pluginClients = new Map<ClientId, WebContents>()
const pluginRouter = new PluginRouter((client, pluginId, name, args) =>
  pluginClients.get(client)?.send(PLUGIN_CHANNELS.event, pluginId, name, args)
)
pluginRouter.activate(checkedHalves(builtinPlugins))

function pluginClientId(contents: WebContents): ClientId {
  return String(contents.id) as ClientId
}

function addPluginClient(contents: WebContents): void {
  const client = pluginClientId(contents)
  pluginClients.set(client, contents)
  contents.once('destroyed', () => pluginClientGone(client))
}

function pluginClientGone(client: ClientId): void {
  pluginClients.delete(client)
  pluginRouter.clientGone(client)
}

ipcMain.handle(PLUGIN_CHANNELS.invoke, (event, ...payload: unknown[]) =>
  toReply(async () => {
    const { pluginId, name, args } = parsePluginCall(payload)
    return await pluginRouter.invoke(pluginClientId(event.sender), pluginId, name, args)
  })
)
ipcMain.on(PLUGIN_CHANNELS.send, (event, ...payload: unknown[]) => {
  try {
    const { pluginId, name, args } = parsePluginCall(payload)
    pluginRouter.send(pluginClientId(event.sender), pluginId, name, args)
  } catch (error) {
    console.error('Dropped a plugin message.', error)
  }
})

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 1024,
    height: 768,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true
    }
  })

  addPluginClient(mainWindow.webContents)

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  // electron-vite injects ELECTRON_RENDERER_URL in dev; load the built file otherwise.
  if (process.env['ELECTRON_RENDERER_URL']) {
    void mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

void app.whenReady().then(() => {
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && !quitHold.isEnding) createWindow()
  })
})

// RTM-13, RTM-15: node-pty waits for a process that could not be ended while Node
// is torn down, so a normal quit would hang. SIGKILL skips that.
const quitHold = new QuitHold(
  [
    {
      get isDone() {
        return terminals.isEmpty
      },
      end: async () => {
        if (!(await terminals.killAll())) throw new Error('A terminal process could not be ended.')
      }
    },
    {
      get isDone() {
        return pluginRouter.isShutDown
      },
      end: () => {
        // RPL-19: a plugin shuts down only after it was told that every window is gone.
        for (const client of [...pluginClients.keys()]) pluginClientGone(client)
        return pluginRouter.shutdown()
      }
    }
  ],
  { quit: () => app.quit(), forceQuit: () => process.kill(process.pid, 'SIGKILL') }
)
app.on('will-quit', (event) => quitHold.onWillQuit(event))

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
