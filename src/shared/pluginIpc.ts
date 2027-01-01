import type { PluginManifest, PluginMessageArgs, PluginMessageName } from '@stoa/plugin-api/shared'

// The generic bridge between the backend and frontend of every plugin (RPL-11..17), shared by
// the backend, preload and the frontend. It knows no plugin.

// IPC channel names. Each carries (pluginId, name, args), but `list` nothing.
// `event` is pushed from the backend; the others come from the frontend.
export const PLUGIN_CHANNELS = {
  list: 'plugin:list',
  invoke: 'plugin:invoke',
  send: 'plugin:send',
  event: 'plugin:event'
} as const

/**
 * How the backend answers `plugin:invoke`. A failure is an answer too, not a rejection: Electron
 * and the context bridge rewrite the message of an error they carry.
 */
export type PluginReply = { ok: true; value: unknown } | { ok: false; message: string }

/** What the preload bridge exposes for plugins, as `window.stoa.plugins`. */
export interface PluginBridge {
  /** The manifests of the loaded plugins, in the order to activate them. */
  list(): Promise<PluginManifest[]>
  /** Calls a handler in a backend. Pass the answer to `unwrapReply`. */
  invoke(
    pluginId: string,
    name: PluginMessageName,
    ...args: PluginMessageArgs
  ): Promise<PluginReply>
  /** Sends a message to a listener in a backend. */
  send(pluginId: string, name: PluginMessageName, ...args: PluginMessageArgs): void
  /** Listens for the events of a backend to this window; returns the unsubscribe function. */
  on(
    pluginId: string,
    name: PluginMessageName,
    listener: (...args: PluginMessageArgs) => void
  ): () => void
}

export interface PluginCall {
  pluginId: string
  name: PluginMessageName
  args: PluginMessageArgs
}

/** Checks what arrives in the backend, which the frontend can make up; throws if it is no call. */
export function parsePluginCall([pluginId, name, args]: unknown[]): PluginCall {
  if (typeof pluginId !== 'string' || typeof name !== 'string' || !Array.isArray(args)) {
    throw new Error('Malformed plugin call.')
  }
  return { pluginId, name, args }
}

/** Runs a call and makes its outcome a reply; never rejects. */
export async function toReply(call: () => Promise<unknown>): Promise<PluginReply> {
  try {
    return { ok: true, value: await call() }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}

/** The result in a reply; throws an error with only the original message if the call failed. */
export function unwrapReply(reply: PluginReply): unknown {
  if (!reply.ok) throw new Error(reply.message)
  return reply.value
}
