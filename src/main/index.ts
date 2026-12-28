import { app, BrowserWindow, ipcMain, protocol, type WebContents } from 'electron'
import { readdir, readFile, realpath } from 'fs/promises'
import { join } from 'path'
import { WORKSPACE_CHANNELS } from '../shared/api'
import type { ClientId } from '@stoa/plugin-api/shared'
import { PLUGIN_CHANNELS, parsePluginCall, toReply } from '../shared/pluginIpc'
import { PLUGIN_SCHEME } from '../shared/pluginUrl'
import type { Workspace } from '../shared/workspace'
import { listWorkspaceNames, createWorkspace, readWorkspace } from './workspaces'
import { pluginDirsFromArgv, workspaceNameFromArgv } from './cli'
import { servePluginFile } from './pluginFiles'
import {
  activateMainHalves,
  loadPlugins,
  type LoadedPlugin,
  type PluginsDirectory
} from './pluginLoader'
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

// Plugin IPC (RPL-11..18). Every window is a client of the plugins from its
// creation until its web contents are destroyed, whether or not it uses them.
const pluginClients = new Map<ClientId, WebContents>()
const pluginRouter = new PluginRouter((client, pluginId, name, args) =>
  pluginClients.get(client)?.send(PLUGIN_CHANNELS.event, pluginId, name, args)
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

/** Loads every plugin and activates its main half. Returns the plugins for which both succeeded. */
async function startPlugins(): Promise<LoadedPlugin[]> {
  const found = await loadPlugins(pluginsDirectories(), {
    readDirectory: (path) => readdir(path),
    readFile: (path) => readFile(path, 'utf8'),
    importModule: (url) => import(/* @vite-ignore */ url)
  })
  return activateMainHalves(found, (main) => pluginRouter.activate(main))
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

void app.whenReady().then(async () => {
  // RPL-37: before the first window, so that no message from it finds a plugin missing.
  offerToWindows(await startPlugins())

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && !quitHold.isEnding) createWindow()
  })
})

// RPL-19, RPL-20: a normal quit can hang on what a plugin could not stop, such as
// a child process that a native module waits for. SIGKILL skips that.
const quitHold = new QuitHold(
  [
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
