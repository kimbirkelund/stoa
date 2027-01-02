import type { PluginMessageArgs, PluginMessageName } from '../shared'
import type { SectionType } from './sections'

/**
 * The frontend of a plugin: the part that runs in each window and contributes what the user
 * sees. It has no Node access; what needs that belongs in the plugin's backend. It is the default
 * export of the module the manifest names as `frontend`.
 *
 * @since 1.0
 */
export interface FrontendPlugin {
  /** The same id as in the plugin's manifest. */
  id: string
  /**
   * Called once each time the page of a window loads, before anything the plugin contributes is used.
   * Returns what the plugin adds to the window.
   *
   * Synchronous: return the contribution itself, not a promise of it. The host refuses the plugin's
   * frontend when this throws or returns anything else, also when a single section type is
   * malformed: the window then gets none of its section types, and its console shows the error.
   *
   * When the page is reloaded, this is called again in the same window, with nothing left of the
   * earlier activation. The backend is not told: to it, the window is the same client as before.
   */
  activate(host: FrontendHost): FrontendContribution
}

/**
 * What the host gives the frontend of a plugin to work with.
 *
 * @since 1.0
 */
export interface FrontendHost {
  /** Talks to the plugin's own backend. Of no use to a plugin without one. */
  channel: PluginChannel
}

/**
 * What the frontend of a plugin adds to a window.
 *
 * @since 1.0
 */
export interface FrontendContribution {
  /** The kinds of section the user can add; empty when the plugin has none. */
  sectionTypes: SectionType[]
}

/**
 * The connection from the frontend of a plugin, in one window, to its backend. It reaches no
 * other plugin.
 *
 * @since 1.0
 */
export interface PluginChannel {
  /**
   * Calls the handler the backend registered under `name` with `BackendHost.handle`, and resolves to
   * its result. Rejects when the handler throws or rejects, when there is no such handler, and when
   * an argument or the result cannot be copied; see `PluginMessageArgs`.
   *
   * When the handler fails, the rejection is a plain `Error` with exactly the message of the
   * handler's error. Its class, stack and other properties do not arrive, so return what the caller
   * must tell apart instead of throwing it.
   */
  invoke(name: PluginMessageName, ...args: PluginMessageArgs): Promise<unknown>
  /**
   * Sends a message to the listener the backend registered under `name` with `BackendHost.on`.
   * Nothing comes back, not even a failure: use `invoke` when the outcome matters. A message under
   * a name without a listener is dropped, and the host logs it. Throws when an argument cannot be
   * copied; see `PluginMessageArgs`.
   *
   * What one window sends, with `send` and `invoke` alike, arrives in the order sent.
   */
  send(name: PluginMessageName, ...args: PluginMessageArgs): void
  /**
   * Listens for the events the backend emits to this window under `name`. Returns a function that
   * stops listening. An event nobody listens for is lost, so listen before making the call that
   * causes it. Events arrive in the order the backend emitted them.
   */
  on(name: PluginMessageName, listener: (...args: PluginMessageArgs) => void): () => void
}
