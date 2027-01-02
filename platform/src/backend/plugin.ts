import type { ClientId, PluginMessageArgs, PluginMessageName } from '../shared'

/**
 * The backend of a plugin: the part that runs in the app's backend process, with full Node access.
 * There is one for all windows. It is the default export of the module the manifest names as
 * `backend`.
 *
 * @since 1.0
 */
export interface BackendPlugin {
  /** The same id as in the plugin's manifest. */
  id: string
  /**
   * Called once, before any window can reach the plugin. Register every handler and listener here,
   * so none is missing when the first message arrives. Synchronous: return the contribution itself,
   * not a promise of it, even when it is empty: the host refuses the plugin otherwise.
   */
  activate(host: BackendHost): BackendContribution
}

/**
 * What the host gives the backend of a plugin to talk to its frontend, which runs once in
 * each window. It reaches no other plugin.
 *
 * @since 1.0
 */
export interface BackendHost {
  /**
   * Answers the calls the frontend makes with `PluginChannel.invoke` under `name`. `client` is
   * the window that calls. What `fn` returns, or the promise it returns resolves to, is the result
   * of the call; when it throws or rejects, the call rejects.
   * Throws when `name` already has a handler.
   */
  handle(
    name: PluginMessageName,
    fn: (client: ClientId, ...args: PluginMessageArgs) => unknown
  ): void
  /**
   * Receives the messages the frontend sends with `PluginChannel.send` under `name`. `client`
   * is the window that sends. The sender gets no result and learns of no failure: when `fn` throws,
   * or returns a promise that rejects, the host logs the error. Messages and calls from one window
   * arrive in the order sent. Throws when `name` already has a listener; a handler of the same name
   * is separate.
   */
  on(
    name: PluginMessageName,
    fn: (client: ClientId, ...args: PluginMessageArgs) => void | Promise<void>
  ): void
  /**
   * Sends an event to the frontend in one window, where `PluginChannel.on` receives it. Does
   * nothing when that window is gone. Events to one window arrive in the order emitted. Throws when
   * an argument cannot be copied; see `PluginMessageArgs`.
   */
  emit(client: ClientId, name: PluginMessageName, ...args: PluginMessageArgs): void
  /**
   * Calls `fn` when a window is gone, whether or not it ever used the plugin. Free what is held for
   * that window here: its frontend gets no chance to ask for it.
   *
   * Reloading the page of a window does not count: the frontend is activated again with the same
   * `ClientId`, and `fn` is not called. So be prepared for a client that starts over while something
   * is still held for it.
   *
   * Can be called more than once; every `fn` is called. When one throws, or returns a promise that
   * rejects, the host logs the error and still calls the others.
   */
  onClientGone(fn: (client: ClientId) => void | Promise<void>): void
}

/**
 * What the backend of a plugin gives back to the host.
 *
 * @since 1.0
 */
export interface BackendContribution {
  /**
   * Called once when the application quits, which waits until the promise settles. By then every
   * window is gone, and the callbacks given to `BackendHost.onClientGone` have been called for each.
   * Stop what would otherwise outlive the application, such as child processes. Leave it out when
   * there is nothing to stop.
   *
   * Reject only when something could not be stopped: the host then logs the error and terminates
   * its own process forcibly. The host sets no time limit, so a promise that never settles keeps
   * the application from quitting.
   */
  shutdown?(): Promise<void>
}
