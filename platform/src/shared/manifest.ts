// With its extension and type, because Node also runs this file as it is.
import versionFile from '../../version.json' with { type: 'json' }

/**
 * The version of the plugin contract this package describes, as `major.minor`; what `apiVersion` is
 * checked against. An addition to the contract raises the minor, a breaking change the major.
 *
 * @since 1.0
 */
export const PLUGIN_API_VERSION: string = versionFile.version.replace(/^(\d+\.\d+).*$/, '$1')

/**
 * What a plugin says about itself, in a file named `stoa-plugin.json` at the plugin's root. The host
 * reads it before it loads any of the plugin's code.
 *
 * A plugin has up to two parts: a frontend, which contributes what the user sees, and a backend,
 * which has full Node access. It must have at least one of them.
 *
 * @since 1.0
 */
export interface PluginManifest {
  /**
   * Identifies the plugin, and must be unique among the plugins of a host. A lowercase letter, then
   * lowercase letters, digits or hyphens. The backend and the frontend declare the same id.
   */
  id: string
  /** The plugin's name as shown to the user. */
  name: string
  /** The plugin's own version, as a semantic version such as `1.2.3` or `1.2.3-beta.1`. */
  version: string
  /**
   * The lowest version of the plugin contract the plugin needs, as `major.minor`, such as `2.1`. The
   * host must provide the same major, and that minor or a higher one; see `PLUGIN_API_VERSION`.
   */
  apiVersion: string
  /**
   * The entry module of the backend, whose default export is a `BackendPlugin`. A path to a
   * file, relative to the plugin's root, with forward slashes and without `..` segments. Leave it
   * out when the plugin has no backend.
   *
   * @since 2.0
   */
  backend?: string
  /**
   * The entry module of the frontend, whose default export is a `FrontendPlugin`. The same kind
   * of path as `backend`. Leave it out when the plugin has no frontend.
   *
   * @since 2.0
   */
  frontend?: string
  /**
   * The stylesheet of the frontend, which the host applies before it activates the frontend. The
   * same kind of path as `backend`. Leave it out when the plugin has no styles of its own.
   */
  stylesheet?: string
}

const API_VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)$/
const ID_PATTERN = /^[a-z][a-z0-9-]*$/
// The pattern semver.org suggests.
const VERSION_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/

/**
 * Checks the content of a `stoa-plugin.json`, already parsed as JSON, and returns it as a manifest.
 * Fields the contract does not define are left out of the result.
 *
 * Throws an `Error` that names the offending field when a field is missing or malformed, when the
 * plugin API here does not provide the `apiVersion`, and when the manifest has neither a `backend` nor
 * a `frontend`.
 *
 * @since 1.0
 */
export function parseManifest(data: unknown): PluginManifest {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new Error('Plugin manifest must be a JSON object.')
  }
  const fields = data as Record<string, unknown>

  // First, because another version of the contract may define the other fields differently.
  const apiVersion = fields.apiVersion
  if (typeof apiVersion !== 'string' || !API_VERSION_PATTERN.test(apiVersion)) {
    throw invalid('apiVersion', 'must be a string of the form "major.minor", such as "2.0"')
  }
  if (!providesApiVersion(PLUGIN_API_VERSION, apiVersion)) {
    throw invalid(
      'apiVersion',
      `${apiVersion} is not supported; the plugin API here is ${PLUGIN_API_VERSION}`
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

  const backend = parsePath(fields, 'backend')
  const frontend = parsePath(fields, 'frontend')
  const stylesheet = parsePath(fields, 'stylesheet')
  if (backend === undefined && frontend === undefined) {
    throw new Error('Plugin manifest must have "backend", "frontend" or both.')
  }

  return {
    id,
    name,
    version,
    apiVersion,
    ...(backend !== undefined && { backend }),
    ...(frontend !== undefined && { frontend }),
    ...(stylesheet !== undefined && { stylesheet })
  }
}

/**
 * Whether a host whose contract is at version `provided` can serve a plugin that needs at least
 * `required`. Both are of the form `major.minor`.
 */
export function providesApiVersion(provided: string, required: string): boolean {
  const [providedMajor, providedMinor] = provided.split('.').map(Number)
  const [requiredMajor, requiredMinor] = required.split('.').map(Number)
  return requiredMajor === providedMajor && requiredMinor <= providedMinor
}

/** The path in `field`, or undefined when the manifest does not have that field. */
function parsePath(
  fields: Record<string, unknown>,
  field: 'backend' | 'frontend' | 'stylesheet'
): string | undefined {
  const path = fields[field]
  if (path === undefined) return undefined
  if (typeof path !== 'string' || !isFileInsidePlugin(path)) {
    throw invalid(
      field,
      "must be the path of a file relative to the plugin's root, with forward slashes and no '..'"
    )
  }
  return path
}

function isFileInsidePlugin(path: string): boolean {
  const segments = path.split('/')
  const last = segments.at(-1)
  return !/^\/|[\\:]/.test(path) && !segments.includes('..') && last !== '' && last !== '.'
}

function invalid(field: keyof PluginManifest, problem: string): Error {
  return new Error(`Plugin manifest "${field}" ${problem}.`)
}
