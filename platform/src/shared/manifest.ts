/** The version of the plugin contract this package describes; what `apiVersion` is checked against. */
export const PLUGIN_API_VERSION = 1

/**
 * What a plugin says about itself, in a file named `stoa-plugin.json` at the plugin's root. The host
 * reads it before it loads any of the plugin's code.
 *
 * A plugin has up to two halves: a renderer half, which contributes what the user sees, and a main
 * half, which has full Node access. It must have at least one of them.
 */
export interface PluginManifest {
  /**
   * Identifies the plugin, and must be unique among the plugins of a host. A lowercase letter, then
   * lowercase letters, digits or hyphens. Both halves declare the same id.
   */
  id: string
  /** The plugin's name as shown to the user. */
  name: string
  /** The plugin's own version, as a semantic version such as `1.2.3` or `1.2.3-beta.1`. */
  version: string
  /** The version of the plugin contract the plugin is written for; see `PLUGIN_API_VERSION`. */
  apiVersion: number
  /**
   * The entry module of the main half, whose default export is a `MainPlugin`. A path to a
   * file, relative to the plugin's root, with forward slashes and without `..` segments. Leave it
   * out when the plugin has no main half.
   */
  main?: string
  /**
   * The entry module of the renderer half, whose default export is a `RendererPlugin`. The same kind
   * of path as `main`. Leave it out when the plugin has no renderer half.
   */
  renderer?: string
}

const ID_PATTERN = /^[a-z][a-z0-9-]*$/
// The pattern semver.org suggests.
const VERSION_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/

/**
 * Checks the content of a `stoa-plugin.json`, already parsed as JSON, and returns it as a manifest.
 * Fields the contract does not define are left out of the result.
 *
 * Throws an `Error` that names the offending field when a field is missing or malformed, when the
 * host does not support the `apiVersion`, and when the manifest has neither a `main` nor a
 * `renderer`.
 */
export function parseManifest(data: unknown): PluginManifest {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new Error('Plugin manifest must be a JSON object.')
  }
  const fields = data as Record<string, unknown>

  // First, because another version of the contract may define the other fields differently.
  const apiVersion = fields.apiVersion
  if (typeof apiVersion !== 'number' || !Number.isInteger(apiVersion) || apiVersion < 1) {
    throw invalid('apiVersion', 'must be a positive integer')
  }
  if (apiVersion !== PLUGIN_API_VERSION) {
    throw invalid(
      'apiVersion',
      `${apiVersion} is not supported; this host supports ${PLUGIN_API_VERSION}`
    )
  }

  const { id, name, version } = fields
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
    throw invalid('id', 'must be a lowercase letter, then lowercase letters, digits or hyphens')
  }
  if (typeof name !== 'string' || name.trim() === '') {
    throw invalid('name', 'must be a non-empty string')
  }
  if (typeof version !== 'string' || !VERSION_PATTERN.test(version)) {
    throw invalid('version', 'must be a semantic version such as 1.2.3')
  }

  const main = parseEntry(fields, 'main')
  const renderer = parseEntry(fields, 'renderer')
  if (main === undefined && renderer === undefined) {
    throw new Error('Plugin manifest must have "main", "renderer" or both.')
  }

  return {
    id,
    name,
    version,
    apiVersion,
    ...(main !== undefined && { main }),
    ...(renderer !== undefined && { renderer })
  }
}

/** The entry path in `field`, or undefined when the plugin does not have that half. */
function parseEntry(
  fields: Record<string, unknown>,
  field: 'main' | 'renderer'
): string | undefined {
  const entry = fields[field]
  if (entry === undefined) return undefined
  if (typeof entry !== 'string' || !isFileInsidePlugin(entry)) {
    throw invalid(
      field,
      "must be the path of a file relative to the plugin's root, with forward slashes and no '..'"
    )
  }
  return entry
}

function isFileInsidePlugin(path: string): boolean {
  const segments = path.split('/')
  const last = segments.at(-1)
  return !/^\/|[\\:]/.test(path) && !segments.includes('..') && last !== '' && last !== '.'
}

function invalid(field: keyof PluginManifest, problem: string): Error {
  return new Error(`Plugin manifest "${field}" ${problem}.`)
}
