import { app, BrowserWindow, ipcMain, webContents, type WebContents } from 'electron'
import { join } from 'path'
import type { PlatformPlaceholder as _PlatformPlaceholder } from '@stoa/plugin-api/renderer'
import { WORKSPACE_CHANNELS } from '../shared/api'
import { TERMINAL_CHANNELS, type TerminalSpawnOptions } from '../shared/terminal'
import type { Workspace } from '../shared/workspace'
import { listWorkspaceNames, createWorkspace, readWorkspace } from './workspaces'
import { workspaceNameFromArgv } from './cli'
import { createPty } from './pty'
import { TerminalSessions } from './terminals'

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
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// RTM-13. Not before-quit: a window can still cancel the quit after that.
// Quits again once the sessions have ended; by then there are none to wait for.
// If a process could not be ended (RTM-15), a normal quit would hang: node-pty
// waits for that process while Node is torn down. SIGKILL skips that.
let endingTerminals = false
app.on('will-quit', (event) => {
  if (terminals.isEmpty) return
  event.preventDefault()
  if (endingTerminals) return
  endingTerminals = true
  void terminals.killAll().then((allExited) => {
    endingTerminals = false
    if (allExited) app.quit()
    else process.kill(process.pid, 'SIGKILL')
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
