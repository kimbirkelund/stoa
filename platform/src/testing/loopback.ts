import type { BackendContribution, BackendHost, BackendPlugin } from '../backend'
import type { PluginChannel } from '../frontend'
import type { ClientId, PluginMessageArgs, PluginMessageName } from '../shared'

type BackendCallback = (client: ClientId, ...args: PluginMessageArgs) => unknown

interface Subscription {
  name: PluginMessageName
  listener: (...args: PluginMessageArgs) => void
}

/** The frontend side of one client. */
interface Window {
  subscriptions: Set<Subscription>
  /** Events not delivered yet, so that one caused by a listener waits for the current one. */
  events: { name: PluginMessageName; args: PluginMessageArgs }[]
  delivering: boolean
}

/**
 * Runs the backend of a plugin in memory, for the plugin's own tests: no application and no second
 * process. Each `ClientId` stands for a window; choose any distinct strings, as in
 * `'window-1' as ClientId`.
 *
 * It keeps to the rules of the real host, including that what crosses between the backend and the
 * frontend is copied, and that only the message of an error does. One difference: messages and
 * events arrive at once, before `send` or `emit` returns, where the real host delivers them a
 * little later. Only what arrives while its receiver is busy waits: an event, until its window has
 * received the one before, and a message or call, until the backend's callback under way has
 * returned.
 *
 * `BackendHost.processEnvironment` returns a copy of the environment of the test, with `STOA_NODE` set
 * to the id given and `STOA_WORKSPACE` always set to `loopback`. `PATH` is unchanged, as in an
 * application that is not packaged.
 *
 * What the real host would log, such as a message under a name the plugin did not register, goes to
 * `console.error`.
 *
 * @since 1.0
 */
export class Loopback {
  private readonly contribution: BackendContribution
  private readonly handlers = new Map<PluginMessageName, BackendCallback>()
  private readonly listeners = new Map<PluginMessageName, BackendCallback>()
  private readonly goneCallbacks: ((client: ClientId) => unknown)[] = []
  private readonly windows = new Map<ClientId, Window>()
  private readonly goneClients = new Set<ClientId>()
  /** Calls into the backend not made yet, so one it causes itself waits for the current one. */
  private readonly backendCalls: (() => void)[] = []
  private inBackend = false
  private shutdownResult: Promise<void> | undefined

  /** Activates `plugin`. Throws when its `activate` does not return a contribution. */
  constructor(plugin: BackendPlugin) {
    const host: BackendHost = {
      handle: (name, fn) => register(this.handlers, 'handler', name, fn),
      on: (name, fn) => register(this.listeners, 'listener', name, fn),
      emit: (client, name, ...args) => this.emit(client, name, args),
      onClientGone: (fn) => {
        this.goneCallbacks.push(fn)
      },
      processEnvironment
    }
    this.contribution = plugin.activate(host)
    if (!isContribution(this.contribution)) {
      throw new Error(`The activate of plugin "${plugin.id}" did not return a contribution.`)
    }
  }

  /**
   * The channel that the frontend in the window `client` would be given. Pass it to the
   * frontend, or use it directly to test the backend. Throws when the client was dropped.
   */
  channelFor(client: ClientId): PluginChannel {
    this.assertPresent(client)
    this.windowOf(client)
    return {
      invoke: (name, ...args) => this.invoke(client, name, args),
      send: (name, ...args) => this.send(client, name, args),
      on: (name, listener) => this.subscribe(client, { name, listener })
    }
  }

  /**
   * Makes the window `client` go away, and tells the plugin. Its channels cannot be used after
   * that, and events emitted to it go nowhere. Dropping it again does nothing.
   */
  dropClient(client: ClientId): void {
    if (this.goneClients.has(client)) return
    this.goneClients.add(client)
    const window = this.windows.get(client)
    if (window) {
      // Emptied, not just forgotten: a delivery may be under way.
      window.subscriptions.clear()
      window.events.length = 0
      this.windows.delete(client)
    }
    for (const fn of this.goneCallbacks) {
      this.callBackend(() =>
        logFailure('A plugin callback for a client that is gone failed.', () => fn(client))
      )
    }
  }

  /**
   * Shuts the plugin down as when the application quits: drops every client still present, then calls
   * the plugin's `shutdown`. Settles as the plugin's own `shutdown`
   * does, and resolves when it has none. The plugin is shut down once, however often this is called.
   */
  shutdown(): Promise<void> {
    if (!this.shutdownResult) {
      for (const client of [...this.windows.keys()]) this.dropClient(client)
      this.shutdownResult = this.resultFromBackend(async () => {
        await this.contribution.shutdown?.()
      })
    }
    return this.shutdownResult
  }

  private async invoke(
    client: ClientId,
    name: PluginMessageName,
    args: PluginMessageArgs
  ): Promise<unknown> {
    this.assertPresent(client)
    const copy = structuredClone(args)
    try {
      const result = await this.resultFromBackend(() => {
        const handler = this.handlers.get(name)
        if (!handler) throw new Error(`The plugin has no handler for "${name}".`)
        return handler(client, ...copy)
      })
      return structuredClone(result)
    } catch (error) {
      // The class and other properties of an error do not survive the way between processes.
      throw new Error(error instanceof Error ? error.message : String(error))
    }
  }

  private send(client: ClientId, name: PluginMessageName, args: PluginMessageArgs): void {
    this.assertPresent(client)
    const copy = structuredClone(args)
    this.callBackend(() => {
      const listener = this.listeners.get(name)
      if (!listener) {
        console.error(`The plugin has no listener for "${name}".`)
        return
      }
      logFailure(`The plugin's listener for "${name}" failed.`, () => listener(client, ...copy))
    })
  }

  /** Runs `call`, which must not throw, as soon as no other call into the backend is running. */
  private callBackend(call: () => void): void {
    this.backendCalls.push(call)
    if (this.inBackend) return
    this.inBackend = true
    for (let next = this.backendCalls.shift(); next; next = this.backendCalls.shift()) next()
    this.inBackend = false
  }

  /** Runs `call` as `callBackend` does, and settles as its result does. */
  private resultFromBackend<T>(call: () => T | Promise<T>): Promise<T> {
    return new Promise((settle) => {
      // The inner executor runs at once, and a throw in it rejects its promise.
      this.callBackend(() => settle(new Promise<T>((resolve) => resolve(call()))))
    })
  }

  private subscribe(client: ClientId, subscription: Subscription): () => void {
    this.assertPresent(client)
    const { subscriptions } = this.windowOf(client)
    subscriptions.add(subscription)
    return () => {
      subscriptions.delete(subscription)
    }
  }

  private emit(client: ClientId, name: PluginMessageName, args: PluginMessageArgs): void {
    if (this.goneClients.has(client)) return
    const copy = structuredClone(args)
    const window = this.windows.get(client)
    if (!window) return
    window.events.push({ name, args: copy })
    if (window.delivering) return
    window.delivering = true
    for (let event = window.events.shift(); event; event = window.events.shift()) {
      deliver(event.name, event.args, window.subscriptions)
    }
    window.delivering = false
  }

  private windowOf(client: ClientId): Window {
    let window = this.windows.get(client)
    if (!window) {
      window = { subscriptions: new Set(), events: [], delivering: false }
      this.windows.set(client, window)
    }
    return window
  }

  private assertPresent(client: ClientId): void {
    if (this.goneClients.has(client)) throw new Error(`The client "${client}" is gone.`)
  }
}

function processEnvironment(nodeId: string): Record<string, string> {
  const environment: Record<string, string> = {}
  for (const [name, value] of Object.entries(process.env)) {
    if (value !== undefined) environment[name] = value
  }
  return { ...environment, STOA_WORKSPACE: 'loopback', STOA_NODE: nodeId }
}

function deliver(
  name: PluginMessageName,
  args: PluginMessageArgs,
  subscriptions: Set<Subscription>
): void {
  for (const subscription of [...subscriptions]) {
    // An earlier listener can have ended this subscription.
    if (subscription.name !== name || !subscriptions.has(subscription)) continue
    logFailure(`A listener for the event "${name}" failed.`, () => subscription.listener(...args))
  }
}

function register(
  callbacks: Map<PluginMessageName, BackendCallback>,
  kind: 'handler' | 'listener',
  name: PluginMessageName,
  fn: BackendCallback
): void {
  if (callbacks.has(name)) throw new Error(`The plugin already has a ${kind} for "${name}".`)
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
