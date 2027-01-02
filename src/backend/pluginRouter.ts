import type { BackendContribution, BackendHost, BackendPlugin } from '@stoa/plugin-api/backend'
import type { ClientId, PluginMessageArgs, PluginMessageName } from '@stoa/plugin-api/shared'
import { buildProcessEnvironment } from './processEnvironment'

/**
 * Sends a plugin's event to the window of a client; throws if an argument cannot be cloned. It is
 * not called for a client reported to `clientGone`.
 */
export type SendEvent = (
  client: ClientId,
  pluginId: string,
  name: PluginMessageName,
  args: PluginMessageArgs
) => void

/** What the environment of a process for a layout node is made from, beside that of the backend. */
export interface NodeProcesses {
  /** The stored name of the workspace held now, if any. It can be claimed after activation. */
  heldWorkspace(): string | undefined
  /** The directory with the `stoa` launcher; only a packaged app has one. */
  readonly launcherDirectory: string | undefined
}

type Callback = (client: ClientId, ...args: PluginMessageArgs) => unknown

interface ActivePlugin {
  handlers: Map<PluginMessageName, Callback>
  listeners: Map<PluginMessageName, Callback>
  goneCallbacks: ((client: ClientId) => unknown)[]
  contribution: BackendContribution
}

// The backend rules of the plugin contract (RPL-*). The IPC primitives are
// injected, so they can be unit-tested without Electron. The loopback in the
// platform's test kit promises plugin authors the same behavior.
export class PluginRouter {
  private readonly plugins = new Map<string, ActivePlugin>()
  private readonly goneClients = new Set<ClientId>()
  private shutdownResult: Promise<void> | undefined
  private shutdownSettled = false

  constructor(
    private readonly sendEvent: SendEvent,
    private readonly processes: NodeProcesses
  ) {}

  // Throws when the plugin cannot be activated, such as when its id is in use
  // (RPL-23). It then gets no calls, and the other plugins are not affected.
  activate(plugin: BackendPlugin): void {
    const { id } = plugin
    if (this.plugins.has(id)) throw new Error(`The plugin id "${id}" is already in use.`)

    const handlers: ActivePlugin['handlers'] = new Map()
    const listeners: ActivePlugin['listeners'] = new Map()
    const goneCallbacks: ActivePlugin['goneCallbacks'] = []
    const host: BackendHost = {
      handle: (name, fn) => register(handlers, `Plugin "${id}" already has a handler`, name, fn),
      on: (name, fn) => register(listeners, `Plugin "${id}" already has a listener`, name, fn),
      emit: (client, name, ...args) => {
        // RPL-22
        if (!this.goneClients.has(client)) this.sendEvent(client, id, name, args)
      },
      onClientGone: (fn) => {
        goneCallbacks.push(fn)
      },
      processEnvironment: (nodeId) =>
        buildProcessEnvironment({
          base: process.env,
          workspace: this.processes.heldWorkspace(),
          nodeId,
          launcherDirectory: this.processes.launcherDirectory,
          platform: process.platform
        })
    }
    const contribution = plugin.activate(host)
    // RPL-28
    if (!isContribution(contribution)) {
      throw new Error(`The activate of plugin "${id}" did not return a contribution.`)
    }
    this.plugins.set(id, { handlers, listeners, goneCallbacks, contribution })
  }

  // RPL-14. Rejects for an unknown plugin id (RPL-12) or name (RPL-13).
  async invoke(
    client: ClientId,
    pluginId: string,
    name: PluginMessageName,
    args: PluginMessageArgs
  ): Promise<unknown> {
    const plugin = this.plugins.get(pluginId)
    if (!plugin) throw new Error(noPlugin(pluginId))
    const handler = plugin.handlers.get(name)
    if (!handler) throw new Error(`Plugin "${pluginId}" has no handler for "${name}".`)
    return await handler(client, ...args)
  }

  // RPL-15. Never throws: the sender cannot be told, so failures are logged
  // (RPL-12, RPL-13, RPL-25).
  send(client: ClientId, pluginId: string, name: PluginMessageName, args: PluginMessageArgs): void {
    const plugin = this.plugins.get(pluginId)
    if (!plugin) {
      console.error(noPlugin(pluginId))
      return
    }
    const listener = plugin.listeners.get(name)
    if (!listener) {
      console.error(`Plugin "${pluginId}" has no listener for "${name}".`)
      return
    }
    logFailure(`Plugin "${pluginId}" failed in its listener for "${name}".`, () =>
      listener(client, ...args)
    )
  }

  // RPL-18. The client's window is gone; its id must not be used for another.
  clientGone(client: ClientId): void {
    if (this.goneClients.has(client)) return
    this.goneClients.add(client)
    for (const [id, plugin] of this.plugins) {
      for (const fn of plugin.goneCallbacks) {
        logFailure(`Plugin "${id}" failed to handle a closed window.`, () => fn(client))
      }
    }
  }

  // RPL-19. Settles when every plugin's shutdown has; rejects with an
  // AggregateError if any of them failed (RPL-20). Each is called only once.
  shutdown(): Promise<void> {
    this.shutdownResult ??= this.shutdownAll()
    return this.shutdownResult
  }

  // Whether there is nothing left to wait for: `shutdown` has settled, or no
  // plugin has one.
  get isShutDown(): boolean {
    if (this.shutdownSettled) return true
    return [...this.plugins.values()].every(({ contribution }) => !contribution.shutdown)
  }

  private async shutdownAll(): Promise<void> {
    const failures: Error[] = []
    await Promise.all(
      [...this.plugins].map(async ([id, { contribution }]) => {
        try {
          await contribution.shutdown?.()
        } catch (cause) {
          failures.push(new Error(`Plugin "${id}" failed to shut down.`, { cause }))
        }
      })
    )
    this.shutdownSettled = true
    if (failures.length > 0) throw new AggregateError(failures, 'Plugins failed to shut down.')
  }
}

function noPlugin(id: string): string {
  return `There is no plugin "${id}" with a backend.`
}

function register(
  callbacks: Map<PluginMessageName, Callback>,
  taken: string,
  name: PluginMessageName,
  fn: Callback
): void {
  if (callbacks.has(name)) throw new Error(`${taken} for "${name}".`)
  callbacks.set(name, fn)
}

/** Runs `action`, and logs when it throws or returns a promise that rejects. */
function logFailure(message: string, action: () => unknown): void {
  const log = (error: unknown): void => console.error(message, error)
  try {
    Promise.resolve(action()).catch(log)
  } catch (error) {
    log(error)
  }
}

// A plugin may have been written without type checking.
function isContribution(value: unknown): value is BackendContribution {
  if (typeof value !== 'object' || value === null || 'then' in value) return false
  const { shutdown } = value as { shutdown?: unknown }
  return shutdown === undefined || typeof shutdown === 'function'
}
