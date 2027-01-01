#!/usr/bin/env node
// Builds a plugin from its source into the form the app loads:
//
//   stoa-build-plugin <plugin directory> <output directory> [--version <semver>] [--watch]
//
// `--version` replaces the version that the plugin's manifest states. `--watch` builds again after
// each change of the plugin's files, until it is interrupted; a build that fails then leaves the output
// of the last one that succeeded.
//
// The output directory must be new, empty or an earlier build, which is replaced. It then holds the
// manifest, `backend.js` and `frontend.js` for the backend and the frontend the plugin has,
// `frontend.css` when the frontend imports styles, source maps, and the packages listed under
// `stoa.nativeDependencies` in the plugin's `package.json`. Those are copied whole, because a
// native module cannot be bundled; a package they need at runtime must be listed too. Everything
// else the plugin imports is bundled, except `electron` and Node's own modules.
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmdirSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import console from 'node:console'
import { createRequire } from 'node:module'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { performance } from 'node:perf_hooks'
import process from 'node:process'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import react from '@vitejs/plugin-react'
import { build } from 'vite'
import { PLUGIN_API_VERSION, parseManifest } from '@stoa/plugin-api/shared'

export const MANIFEST_FILE = 'stoa-plugin.json'

// Makes Node load backend.js as an ES module wherever the output directory is copied to.
const BUILT_PACKAGE = { type: 'module' }

/** How often a watch looks for changes, in ms. */
const WATCH_INTERVAL = 200

/** What a watch leaves out wherever it is. `.git` is a file in a worktree or a submodule. */
const UNWATCHED_NAMES = ['.git', 'node_modules']

/** Reads and validates the manifest in a plugin's directory. */
export function readManifest(pluginDir) {
  return parseManifest(readJson(join(pluginDir, MANIFEST_FILE)))
}

/**
 * Builds the plugin in `pluginDir` into `outDir`, replacing an earlier build there. Throws, and leaves
 * the directory alone, when it holds anything else. A build that fails leaves no output directory.
 *
 * The built manifest gets `version`, or the version of the source manifest when that is left out.
 */
export async function buildPlugin(pluginDir, outDir, { version } = {}) {
  const root = realpathSync(pluginDir)
  const out = resolve(outDir)
  const sourceManifest = readManifest(root)
  const manifest =
    version === undefined ? sourceManifest : parseManifest({ ...sourceManifest, version })
  const nativePackages = readJson(join(root, 'package.json')).stoa?.nativeDependencies ?? []

  mkdirSync(out, { recursive: true })
  checkReplaceable(root, out)
  rmSync(out, { recursive: true })
  mkdirSync(out)

  try {
    await writePlugin(root, out, manifest, nativePackages)
  } catch (error) {
    // What is left of it would not be recognized as an earlier build by the next one.
    rmSync(out, { recursive: true, force: true })
    throw error
  }
}

/**
 * Builds the plugin in `pluginDir` into `outDir`, and again after each change of a file in `pluginDir`.
 * Throws when `buildPlugin` would refuse the directory. After that, a build that fails is only logged,
 * and leaves the last good output. `stop` ends the watch, and resolves when a build under way is done.
 */
export function watchPlugin(pluginDir, outDir, { version, logger = console } = {}) {
  // As the file system spells them, so that the output is recognized among the files of the plugin.
  const root = realpathSync.native(pluginDir)
  const out = realPathOf(resolve(outDir))
  // Every build goes here first. As deep as the output, so that the paths in the source maps hold after
  // the move; and not beside it, where an app that loads the output's siblings would find it.
  // Two watches at a time get in each other's way when both this directory and the name of the output
  // are the same for them, as with `plugins/a/dist` and `plugins/b/dist`.
  const stagingParent = join(dirname(dirname(out)), '.stoa-build')
  const staging = join(stagingParent, basename(out))
  if (existsSync(out)) checkReplaceable(root, out)
  if (isInside(root, staging)) throw replacesSource(staging)

  let stopped = false
  /** Whether removing the output failed, so that what is left may not look like a build any more. */
  let partlyRemoved = false
  const log = (outcome) => logger.log(`${new Date().toLocaleTimeString()} ${outcome}`)

  async function rebuild() {
    try {
      // A run that was killed can have left part of a build, which buildPlugin would refuse.
      rmSync(staging, { recursive: true, force: true, maxRetries: 5 })
      await buildPlugin(root, staging, { version })
      mkdirSync(dirname(out), { recursive: true })
      // Again, because something else can have taken its place since.
      if (existsSync(out) && !partlyRemoved) checkReplaceable(root, out)
      partlyRemoved = true
      rmSync(out, { recursive: true, force: true, maxRetries: 5 })
      partlyRemoved = false
      await move(staging, out)
      log(`Built ${out}`)
    } catch (error) {
      logger.error(error instanceof Error ? error.message : String(error))
      log('Build failed; waiting for a change')
    }
  }

  /** Resolves when the files differ from `built` and are no longer changing, or the watch is stopped. */
  async function changeSince(built) {
    let previous = built
    let interval = WATCH_INTERVAL
    while (!stopped) {
      await sleep(interval)
      const start = performance.now()
      const current = await describeFiles(root, [out, stagingParent])
      if (current !== built && current === previous) return
      previous = current
      // Keeps the load low when there are very many files.
      interval = Math.max(WATCH_INTERVAL, 10 * (performance.now() - start))
    }
  }

  async function run() {
    while (!stopped) {
      // Before the build, so that a change during it is seen afterwards.
      const files = await describeFiles(root, [out, stagingParent])
      await rebuild()
      await changeSince(files)
    }
    try {
      rmdirSync(stagingParent)
    } catch {
      // Another watch uses it, or no build came as far as making it.
    }
  }

  const finished = run()
  return {
    stop: () => {
      stopped = true
      return finished
    }
  }
}

/**
 * A text that differs when a file in `root` was added, removed or written. It leaves out the
 * directories in `ignored`, and everything named in `UNWATCHED_NAMES`.
 * A link to a directory is not followed, so changes behind it go unnoticed.
 *
 * Looking at the files again and again, rather than being notified, works alike on every system, misses
 * nothing that happens during a build, and does not need a watcher for each directory in node_modules.
 */
async function describeFiles(root, ignored) {
  const files = []
  async function visit(directory) {
    // What cannot be read, or is gone by now, counts as absent; the build tells what it misses.
    const entries = await readdir(directory, { withFileTypes: true }).catch(() => [])
    await Promise.all(
      entries.map(async (entry) => {
        const path = join(directory, entry.name)
        if (UNWATCHED_NAMES.includes(entry.name) || ignored.includes(path)) return
        if (entry.isDirectory()) return visit(path)
        const stats = await stat(path, { bigint: true }).catch(() => undefined)
        if (stats?.isFile()) files.push(`${path}|${stats.mtimeNs}|${stats.size}|${stats.ino}`)
      })
    )
  }
  await visit(root)
  return files.sort().join('\n')
}

/** Renames a directory. On Windows that fails while a virus scanner, say, has a file in it open. */
async function move(from, to) {
  for (let attempt = 1; ; attempt++) {
    try {
      return renameSync(from, to)
    } catch (error) {
      if (attempt === 10 || !['EACCES', 'EBUSY', 'EPERM'].includes(error.code)) throw error
      await sleep(100)
    }
  }
}

/** The real path of a file or directory, of which the last parts need not exist. */
function realPathOf(path) {
  return existsSync(path)
    ? realpathSync.native(path)
    : join(realPathOf(dirname(path)), basename(path))
}

const isInside = (path, directory) => `${path}${sep}`.startsWith(`${directory}${sep}`)

const replacesSource = (out) =>
  new Error(`The output directory ${out} would replace the plugin's source.`)

/** Throws unless `out`, which exists, is empty or an earlier build, and does not contain `root`. */
function checkReplaceable(root, out) {
  if (isInside(root, realpathSync(out))) throw replacesSource(out)
  if (readdirSync(out).length > 0 && !isEarlierBuild(out)) {
    throw new Error(
      `The output directory ${out} is not empty and does not hold an earlier build of a plugin.`
    )
  }
}

/**
 * Whether `directory` holds what this script writes, whatever `apiVersion` its manifest states. A
 * build for plugin API 1.x does not count, because its manifest fields and files have other names; it
 * must be deleted by hand. A plugin's source has a manifest as well.
 */
function isEarlierBuild(directory) {
  try {
    const builtManifest = readJson(join(directory, MANIFEST_FILE))
    if (builtManifest.apiVersion === undefined) return false
    const { backend, frontend } = parseManifest({
      ...builtManifest,
      apiVersion: PLUGIN_API_VERSION
    })
    const packageJson = readJson(join(directory, 'package.json'))
    return (
      (backend === undefined || backend === 'backend.js') &&
      (frontend === undefined || frontend === 'frontend.js') &&
      // A plugin written by hand can have the same names, but hardly source maps.
      [backend, frontend].every((entry) => !entry || existsSync(join(directory, `${entry}.map`))) &&
      JSON.stringify(packageJson) === JSON.stringify(BUILT_PACKAGE)
    )
  } catch {
    return false
  }
}

async function writePlugin(root, out, manifest, nativePackages) {
  // Vite and the React plugin choose development code by this variable, whatever the mode is.
  const nodeEnv = process.env.NODE_ENV
  process.env.NODE_ENV = 'production'
  try {
    if (manifest.frontend) await build(frontendConfig(root, out, manifest.frontend))
    if (manifest.backend) await build(backendConfig(root, out, manifest.backend, nativePackages))
  } finally {
    if (nodeEnv === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = nodeEnv
  }

  for (const name of nativePackages) copyPackage(name, root, out)
  writeJson(join(out, MANIFEST_FILE), {
    ...manifest,
    backend: manifest.backend && 'backend.js',
    frontend: manifest.frontend && 'frontend.js',
    // Styles are found by the frontend importing them, whatever the source manifest says.
    stylesheet: existsSync(join(out, 'frontend.css')) ? 'frontend.css' : undefined
  })
  writeJson(join(out, 'package.json'), BUILT_PACKAGE)
}

function commonConfig(root) {
  return {
    root,
    configFile: false,
    envDir: false,
    publicDir: false,
    logLevel: 'warn',
    mode: 'production'
  }
}

function frontendConfig(root, outDir, entry) {
  return {
    ...commonConfig(root),
    plugins: [react()],
    // A linked package can have a React of its own, and hooks break when two are bundled.
    resolve: { dedupe: ['react', 'react-dom'] },
    // Library mode leaves this for a later bundler to replace, but nothing bundles the output again.
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: {
      outDir,
      emptyOutDir: false,
      sourcemap: true,
      lib: {
        entry: join(root, entry),
        formats: ['es'],
        fileName: () => 'frontend.js',
        cssFileName: 'frontend'
      }
    }
  }
}

function backendConfig(root, outDir, entry, nativePackages) {
  const external = ['electron', ...nativePackages]
  return {
    ...commonConfig(root),
    ssr: { target: 'node', noExternal: true },
    build: {
      outDir,
      emptyOutDir: false,
      sourcemap: true,
      target: 'node24',
      ssr: join(root, entry),
      rolldownOptions: {
        external: (id) => external.some((name) => id === name || id.startsWith(`${name}/`)),
        output: { format: 'es', entryFileNames: 'backend.js', chunkFileNames: 'backend-[hash].js' }
      }
    }
  }
}

function copyPackage(name, root, outDir) {
  const source = findPackage(name, root)
  // node-gyp leaves links to the build machine's Python here.
  const buildTools = join('build', 'node_gyp_bins')
  cpSync(source, join(outDir, 'node_modules', name), {
    recursive: true,
    dereference: true,
    filter: (path) => relative(source, path) !== buildTools
  })
}

/** The directory of an installed package, found as Node would find it from the plugin. */
function findPackage(name, root) {
  // Not require.resolve(`${name}/package.json`): a package's `exports` can hide that file.
  const parents = createRequire(join(root, 'package.json')).resolve.paths(name) ?? []
  const found = parents
    .map((parent) => join(parent, name))
    .find((directory) => existsSync(join(directory, 'package.json')))
  if (!found) throw new Error(`The native dependency "${name}" of ${root} is not installed.`)
  return realpathSync(found)
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function writeJson(path, value) {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { version: { type: 'string' }, watch: { type: 'boolean' } }
  })
  const [pluginDir, outDir, ...rest] = positionals
  if (!pluginDir || !outDir || rest.length > 0) {
    throw new Error(
      'Usage: stoa-build-plugin <plugin directory> <output directory> [--version <semver>] [--watch]'
    )
  }
  const { version, watch } = values
  if (watch) {
    const watching = watchPlugin(pluginDir, outDir, { version })
    // The process then ends by itself. A second interrupt ends it at once.
    process.once('SIGINT', () => void watching.stop())
  } else {
    await buildPlugin(pluginDir, outDir, { version })
  }
}
