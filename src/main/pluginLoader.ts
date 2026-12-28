import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { MainPlugin } from '@stoa/plugin-api/main'
import { parseManifest, type PluginManifest } from '@stoa/plugin-api/shared'

const MANIFEST_FILE = 'stoa-plugin.json'

/** How long a main half may take to be imported. Without a limit, one that hangs keeps the app from opening. */
export const IMPORT_TIMEOUT_MS = 10_000

/** A plugins directory: each child directory that holds a manifest is a plugin (RPL-33). */
export interface PluginsDirectory {
  path: string
  /** Whether it is normal that the directory does not exist (RPL-34). */
  mayBeMissing?: boolean
}

export interface LoadedPlugin {
  manifest: PluginManifest
  /** The absolute path of the directory that holds the plugin. */
  directory: string
  /** Absent when the plugin has only a renderer half. */
  main?: MainPlugin
}

/** What the loader needs of the system, injected so that its rules can be tested without files. */
export interface LoaderSystem {
  /** The names of what is in a directory. */
  readDirectory(path: string): Promise<string[]>
  readFile(path: string): Promise<string>
  importModule(url: string): Promise<unknown>
}

/**
 * Finds the plugins in `directories` and imports their main halves, without activating them. Where
 * plugins share an id the first one counts, so the built-in directory must come first (RPL-42,
 * RPL-43). Never rejects: what cannot be loaded is logged and left out.
 */
export async function loadPlugins(
  directories: readonly PluginsDirectory[],
  system: LoaderSystem
): Promise<LoadedPlugin[]> {
  const plugins: LoadedPlugin[] = []
  const ids = new Set<string>()
  for (const directory of await findCandidates(directories, system)) {
    try {
      const manifest = await readManifest(directory, system)
      if (!manifest) continue
      if (ids.has(manifest.id)) {
        throw new Error(`The plugin id "${manifest.id}" is already in use.`)
      }
      // Taken even if the main half fails: a duplicate never stands in for the plugin it duplicates.
      ids.add(manifest.id)
      const main = await importMain(directory, manifest, system)
      plugins.push({ manifest, directory, ...(main && { main }) })
    } catch (error) {
      logSkipped(directory, error)
    }
  }
  return plugins
}

/**
 * Activates the main halves with `activate`, and returns the plugins that can be used: those without
 * a main half too, but not those for which `activate` throws, which are logged (RPL-44).
 */
export function activateMainHalves(
  plugins: readonly LoadedPlugin[],
  activate: (main: MainPlugin) => void
): LoadedPlugin[] {
  return plugins.filter(({ directory, main }) => {
    try {
      if (main) activate(main)
      return true
    } catch (error) {
      logSkipped(directory, error)
      return false
    }
  })
}

/** What is in the plugins directories, in order of precedence. Not all of it need be plugins. */
async function findCandidates(
  directories: readonly PluginsDirectory[],
  system: LoaderSystem
): Promise<string[]> {
  const candidates: string[] = []
  for (const { path, mayBeMissing } of directories) {
    const root = resolve(path)
    try {
      const names = await system.readDirectory(root)
      candidates.push(...names.sort().map((name) => join(root, name)))
    } catch (error) {
      if (mayBeMissing && hasCode(error, 'ENOENT')) continue
      // RPL-46
      console.error(`Could not read the plugins directory ${root}.`, error)
    }
  }
  return candidates
}

/** The manifest in `directory`, or undefined when that is not a plugin (RPL-33). */
async function readManifest(
  directory: string,
  system: LoaderSystem
): Promise<PluginManifest | undefined> {
  let content: string
  try {
    content = await system.readFile(join(directory, MANIFEST_FILE))
  } catch (error) {
    // Asking for the manifest of a file gives ENOTDIR.
    if (hasCode(error, 'ENOENT', 'ENOTDIR')) return undefined
    throw error
  }
  return parseManifest(JSON.parse(content))
}

async function importMain(
  directory: string,
  { id, main: entry }: PluginManifest,
  system: LoaderSystem
): Promise<MainPlugin | undefined> {
  if (entry === undefined) return undefined
  const module = await withinTimeout(
    system.importModule(pathToFileURL(join(directory, entry)).href),
    `The main half of plugin "${id}" was not imported within ${IMPORT_TIMEOUT_MS / 1000} seconds.`
  )
  const main = (module as { default?: MainPlugin | null }).default
  if (typeof main !== 'object' || main === null) {
    throw new Error(`The main half of plugin "${id}" is not the default export of ${entry}.`)
  }
  // RPL-23
  if (main.id !== id) {
    throw new Error(`The main half with id "${main.id}" belongs to a manifest with id "${id}".`)
  }
  return main
}

/** Settles as `pending` does, or rejects with `message` when that takes too long. */
async function withinTimeout<T>(pending: Promise<T>, message: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(message)), IMPORT_TIMEOUT_MS)
  })
  try {
    // The race also handles a rejection of `pending` that comes after the timeout.
    return await Promise.race([pending, timeout])
  } finally {
    clearTimeout(timer)
  }
}

function hasCode(error: unknown, ...codes: string[]): boolean {
  return error instanceof Error && codes.includes((error as NodeJS.ErrnoException).code ?? '')
}

function logSkipped(directory: string, error: unknown): void {
  console.error(`Skipped the plugin in ${directory}.`, error)
}
