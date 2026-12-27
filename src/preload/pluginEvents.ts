import type { PluginMessageArgs, PluginMessageName } from '@stoa/plugin-api/shared'

interface Subscription {
  pluginId: string
  name: PluginMessageName
  listener: (...args: PluginMessageArgs) => void
}

/** Hands the plugin events that reach this window to the listeners for them (RPL-16). */
export class PluginEvents {
  private readonly subscriptions = new Set<Subscription>()

  /** Returns the unsubscribe function. */
  on(pluginId: string, name: PluginMessageName, listener: Subscription['listener']): () => void {
    const subscription = { pluginId, name, listener }
    this.subscriptions.add(subscription)
    return () => {
      this.subscriptions.delete(subscription)
    }
  }

  deliver(pluginId: string, name: PluginMessageName, args: PluginMessageArgs): void {
    for (const subscription of [...this.subscriptions]) {
      if (subscription.pluginId !== pluginId || subscription.name !== name) continue
      // An earlier listener can have ended this subscription.
      if (!this.subscriptions.has(subscription)) continue
      try {
        subscription.listener(...args)
      } catch (error) {
        console.error(`Plugin "${pluginId}" failed in its listener for "${name}".`, error)
      }
    }
  }
}
