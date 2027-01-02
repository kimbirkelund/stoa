import { app, BrowserWindow, ipcMain, protocol, type WebContents } from 'electron'
import { writeSync } from 'fs'
import { readdir, readFile, realpath } from 'fs/promises'
import { join } from 'path'
import { COMMAND_CHANNELS, LAYOUT_CHANNELS, WORKSPACE_CHANNELS } from '../shared/api'
import type { ClientId } from '@stoa/plugin-api/shared'
import { findNode } from '../shared/layout'
import { PLUGIN_CHANNELS, parsePluginCall, toReply } from '../shared/pluginIpc'
import { PLUGIN_SCHEME } from '../shared/pluginUrl'
import { configDir } from './workspaces'
import {
  backgroundFromArgv,
  clientCommandFromArgv,
  pluginDirsFromArgv,
  positionFromArgv,
  workspaceNameFromArgv
} from './cli'
import { CommandRegistry } from './commands/registry'
import { WindowCommands } from './commands/windowCommands'
import { endpointAddress, resolveConfigDir } from './endpoint'
import { LayoutStore } from './layout'
import { registerLayoutCommands } from './layoutCommands'
import { servePluginFile } from './pluginFiles'
import {
  activateBackends,
  loadPlugins,
  type LoadedPlugin,
  type PluginsDirectory
} from './pluginLoader'
import { PluginRouter } from './pluginRouter'
import { inOrder, QuitHold, type QuitTask } from './quitHold'
import { WorkspaceHolder } from './workspaceHolder'

// RPL-61. Started from a terminal of another Stoa, this process inherits the values of that one.
delete process.env.STOA_WORKSPACE
delete process.env.STOA_NODE

// RSH-4. Before Electron is ready, `app.exit` ends the process at once: nothing below runs.
const clientCommand = clientCommandFromArgv(process.argv, app.isPackaged)
if (clientCommand !== null) {
  try {
    // Synchronous, or the exit could cut it off.
    writeSync(
      process.stderr.fd,
      `"${clientCommand}" is a command of the command-line client. Use the "stoa" launcher to run it.\n`
    )
  } catch {
    // Started without a standard error, as a GUI app on Windows can be. The exit code still tells.
  }
  app.exit(2)
}

// Set as soon as the app starts to quit, which is before the quit is held: a window that is about
// to close must not be shown to a process that then relies on it (RCE-21).
let quitting = false
app.on('before-quit', () => {
  quitting = true
})

let windowsAreReady = (): void => {}
const windowsReady = new Promise<void>((resolve) => {
  windowsAreReady = resolve
})

const layout = new LayoutStore()

// What the endpoint of the workspace lists and runs.
const commands = new CommandRegistry((id) => findNode(layout.get(), id)?.type)
registerLayoutCommands(commands, layout)

const windowCommands = new WindowCommands({
  windowsReady,
  isQuitting: () => quitting,
  send: (request) => {
    // Without a window the app is about to quit, which answers the command (RWS-16, RCM-29).
    const [window] = BrowserWindow.getAllWindows()
    window?.webContents.send(COMMAND_CHANNELS.run, request)
  }
})
windowCommands.registerIn(commands)
ipcMain.on(COMMAND_CHANNELS.result, (_event, response: unknown) =>
  windowCommands.answered(response)
)
app.on('before-quit', () => windowCommands.quitStarted())

// RCE-30: whether the workbench in the window listens for commands.
let workbenchListens = false
ipcMain.on(COMMAND_CHANNELS.listening, () => {
  workbenchListens = true
})

function trackWorkbench(contents: WebContents): void {
  const gone = (): void => {
    workbenchListens = false
  }
  // Also on a reload, and before the new page can send anything.
  contents.on('did-navigate', gone)
  // A crash leaves the web contents alive.
  contents.on('render-process-gone', gone)
  contents.once('destroyed', gone)
}

const workspaceHolder = new WorkspaceHolder(
  {
    endpointOf: async (name) =>
      endpointAddress(await resolveConfigDir(configDir()), name, process.platform),
    windowsReady,
    showWindow,
    isReady: () => workbenchListens,
    isQuitting: () => quitting,
    quit: () => app.quit()
  },
  commands
)

// Workspace IPC (RWS-1/3/4, RWL-1/2). Handlers reject on invalid/duplicate/
// unopenable so the frontend can degrade gracefully.
ipcMain.handle(WORKSPACE_CHANNELS.initial, () => workspaceHolder.current())
ipcMain.handle(WORKSPACE_CHANNELS.list, () => workspaceHolder.list())
ipcMain.handle(WORKSPACE_CHANNELS.create, (_event, name: string) => workspaceHolder.create(name))
ipcMain.handle(WORKSPACE_CHANNELS.open, (_event, name: string) => workspaceHolder.open(name))

// Layout IPC (RWB-22, RWB-27, RWB-28).
ipcMain.handle(LAYOUT_CHANNELS.get, () => layout.get())
ipcMain.on(LAYOUT_CHANNELS.apply, (event, envelope: unknown, seq: unknown) =>
  layout.apply(event.sender.id, envelope, seq)
)

function addLayoutWindow(contents: WebContents): void {
  const { id } = contents
  layout.addWindow(id, (state, seq) => contents.send(LAYOUT_CHANNELS.changed, state, seq))
  // Also on a reload, and before the new page can send anything (RWB-29).
  contents.on('did-navigate', () => layout.pageLoaded(id))
  contents.once('destroyed', () => layout.removeWindow(id))
}

// Plugin IPC (RPL-11..18). Every window is a client of the plugins from its
// creation until its web contents are destroyed, whether or not it uses them.
const pluginClients = new Map<ClientId, WebContents>()
const pluginRouter = new PluginRouter(
  (client, pluginId, name, args) =>
    pluginClients.get(client)?.send(PLUGIN_CHANNELS.event, pluginId, name, args),
  {
    heldWorkspace: () => workspaceHolder.heldName,
    // RPL-60. Packaged, the launcher is beside the asar (see electron-builder.yml). The same one runs
    // the build of a checkout.
    launcherDirectory: app.isPackaged
      ? join(process.resourcesPath, 'bin')
      : join(__dirname, '../../packaging/bin')
  }
)

// Possible only before Electron is ready, and only once.
protocol.registerSchemesAsPrivileged([
  {
    scheme: PLUGIN_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true }
  }
])

// RPL-31, RPL-32. In order of precedence: built-in plugins win from others (RPL-42, RPL-43).
function pluginsDirectories(): PluginsDirectory[] {
  return [
    // Packaged, the built-in plugins are beside the asar (see electron-builder.yml).
    {
      path: app.isPackaged ? join(process.resourcesPath, 'plugins') : join(__dirname, '../plugins')
    },
    { path: join(app.getPath('userData'), 'plugins'), mayBeMissing: true },
    ...pluginDirsFromArgv(process.argv).map((path) => ({ path }))
  ]
}

/** Loads every plugin and activates its backend. Returns the plugins for which both succeeded. */
async function startPlugins(): Promise<LoadedPlugin[]> {
  const found = await loadPlugins(pluginsDirectories(), {
    readDirectory: (path) => readdir(path),
    readFile: (path) => readFile(path, 'utf8'),
    importModule: (url) => import(/* @vite-ignore */ url)
  })
  return activateBackends(found, (backend) => pluginRouter.activate(backend))
}

/** Lets windows ask which plugins there are, and load the files of those (RPL-38). */
function offerToWindows(plugins: readonly LoadedPlugin[]): void {
  ipcMain.handle(PLUGIN_CHANNELS.list, () => plugins.map(({ manifest }) => manifest))
  const directories = new Map(plugins.map(({ manifest, directory }) => [manifest.id, directory]))
  protocol.handle(PLUGIN_SCHEME, ({ url }) =>
    servePluginFile(url, directories, {
      realPath: (path) => realpath(path),
      readFile: (path) => readFile(path)
    })
  )
}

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
    // RSH-3: without a position, Electron centers the window.
    ...positionFromArgv(process.argv),
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true
    }
  })

  // RWS-15: or window.open and links with a target would make a second window.
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  addPluginClient(mainWindow.webContents)
  addLayoutWindow(mainWindow.webContents)
  trackWorkbench(mainWindow.webContents)

  // The page kept its window open, which cancels a quit.
  mainWindow.webContents.on('will-prevent-unload', () => {
    quitting = false
  })

  mainWindow.on('ready-to-show', () => {
    // RSH-2: a background launch shows the window without asking for focus.
    if (backgroundFromArgv(process.argv)) mainWindow.showInactive()
    else mainWindow.show()
  })

  // electron-vite injects ELECTRON_RENDERER_URL in dev; load the built file otherwise.
  if (process.env['ELECTRON_RENDERER_URL']) {
    void mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void mainWindow.loadFile(join(__dirname, '../frontend/index.html'))
  }
}

// RCE-16, RCE-20
function showWindow(): void {
  const [window] = BrowserWindow.getAllWindows()
  if (window.isMinimized()) window.restore()
  window.show()
  app.focus({ steal: true })
  window.focus()
}

void app.whenReady().then(async () => {
  // Before anything else, as this process quits if another one holds the workspace (RWS-7).
  if (!(await workspaceHolder.start(workspaceNameFromArgv(process.argv)))) return

  // RPL-37: before the first window, so that no message from it finds a plugin missing.
  offerToWindows(await startPlugins())

  // RPL-29: a request to close the workspace can have come by now.
  if (quitting) return
  createWindow()
  windowsAreReady()
})

// RPL-19, RPL-20: a normal quit can hang on what a plugin could not stop, such as
// a child process that a native module waits for. SIGKILL skips that.
const plugins: QuitTask = {
  get isDone() {
    return pluginRouter.isShutDown
  },
  end: () => {
    // RPL-19: a plugin shuts down only after it was told that every window is gone.
    for (const client of [...pluginClients.keys()]) pluginClientGone(client)
    return pluginRouter.shutdown()
  }
}
// The endpoint last (RWS-8): the workspace is held until the plugins have let go of it.
const quitHold = new QuitHold([inOrder(plugins, workspaceHolder)], {
  quit: () => app.quit(),
  forceQuit: () => process.kill(process.pid, 'SIGKILL')
})
app.on('will-quit', (event) => quitHold.onWillQuit(event))

// RWS-16: on macOS too, or a process that nothing shows would go on holding its workspace.
app.on('window-all-closed', () => app.quit())
