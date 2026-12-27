import type { RendererPlugin, SectionType } from '@stoa/plugin-api/renderer'
import placeholder from 'stoa-plugin-placeholder/renderer'
import placeholderManifest from 'stoa-plugin-placeholder/manifest'
import terminal from 'stoa-plugin-terminal/renderer'
import terminalManifest from 'stoa-plugin-terminal/manifest'
import { checkedHalves, type BuiltinPlugin } from '../../shared/builtinPlugin'
import type { PluginBridge } from '../../shared/pluginIpc'
import { pluginChannel } from './plugins/pluginChannel'

/**
 * The renderer halves of the plugins shipped with the app. This is the only file of the renderer that
 * may import plugin packages (see docs/architecture.md).
 */
const builtinPlugins: readonly BuiltinPlugin<RendererPlugin>[] = [
  { manifest: placeholderManifest, half: placeholder },
  { manifest: terminalManifest, half: terminal }
]

/**
 * Activates the plugins, each with a channel of its own over `bridge` (RPL-5), and returns the section
 * types they contribute, in order. Throws at the first plugin that cannot be activated (RPL-27).
 */
export function activateBuiltinPlugins(
  bridge: PluginBridge,
  plugins: readonly BuiltinPlugin<RendererPlugin>[] = builtinPlugins
): SectionType[] {
  const ids = new Set<string>()
  return checkedHalves(plugins).flatMap((plugin) => {
    if (ids.has(plugin.id)) throw new Error(`The plugin id "${plugin.id}" is already in use.`)
    ids.add(plugin.id)
    return plugin.activate({ channel: pluginChannel(bridge, plugin.id) }).sectionTypes
  })
}
