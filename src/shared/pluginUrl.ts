/** The scheme from which a window loads the files of plugins, with the plugin's id as the host. */
export const PLUGIN_SCHEME = 'stoa-plugin'

/**
 * The URL of a file of a plugin, given its path as in the manifest. Ids are lowercase letters, digits
 * and hyphens, so as a host they are neither changed by a URL parser nor confused with each other.
 */
export function pluginFileUrl(pluginId: string, path: string): string {
  return `${PLUGIN_SCHEME}://${pluginId}/${path.split('/').map(encodeURIComponent).join('/')}`
}
