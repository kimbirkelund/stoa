/**
 * What belongs to neither half alone: the types of what passes between the halves, and the plugin
 * manifest with its check and the version of the plugin API. Needs neither Node nor a browser.
 *
 * @packageDocumentation
 */

// With its extension, because Node also runs this file as it is.
export { PLUGIN_API_VERSION, parseManifest } from './manifest.ts'
export type { PluginManifest } from './manifest.ts'
export type { ClientId, PluginMessageArgs, PluginMessageName } from './plugin'
