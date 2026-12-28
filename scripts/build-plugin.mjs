// Builds a plugin from its source into the form the app loads:
//
//   node scripts/build-plugin.mjs <plugin directory> <output directory>
//
// The output directory must be new, empty or an earlier build, which is replaced. It then holds the manifest, `main.js` and `renderer.js` for
// the halves the plugin has, `renderer.css` when the renderer half imports styles, source maps, and
// the packages listed under `stoa.nativeDependencies` in the plugin's `package.json`. Those are copied
// whole, because a native module cannot be bundled; a package they need at runtime must be listed too.
// Everything else the plugin imports is bundled, except `electron` and Node's own modules.
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { createRequire } from 'node:module'
import { join, relative, resolve, sep } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { build } from 'vite'
import { parseManifest } from '../platform/src/shared/manifest.ts'

export const MANIFEST_FILE = 'stoa-plugin.json'

// Makes Node load main.js as an ES module wherever the output directory is copied to.
const BUILT_PACKAGE = { type: 'module' }

/** Reads and validates the manifest in a plugin's directory. */
export function readManifest(pluginDir) {
  return parseManifest(readJson(join(pluginDir, MANIFEST_FILE)))
}

/**
 * Builds the plugin in `pluginDir` into `outDir`, replacing an earlier build there. Throws, and leaves
 * the directory alone, when it holds anything else. A build that fails leaves no output directory.
 */
export async function buildPlugin(pluginDir, outDir) {
  const root = realpathSync(pluginDir)
  const out = resolve(outDir)
  const manifest = readManifest(root)
  const nativePackages = readJson(join(root, 'package.json')).stoa?.nativeDependencies ?? []

  mkdirSync(out, { recursive: true })
  if (`${root}${sep}`.startsWith(`${realpathSync(out)}${sep}`)) {
    throw new Error(`The output directory ${out} would replace the plugin's source.`)
  }
  if (readdirSync(out).length > 0 && !isEarlierBuild(out)) {
    throw new Error(
      `The output directory ${out} is not empty and does not hold an earlier build of a plugin.`
    )
  }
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

/** Whether `directory` holds what this script writes. A plugin's source has a manifest as well. */
function isEarlierBuild(directory) {
  try {
    const { main = 'main.js', renderer = 'renderer.js' } = readManifest(directory)
    const packageJson = readJson(join(directory, 'package.json'))
    return (
      main === 'main.js' &&
      renderer === 'renderer.js' &&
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
    if (manifest.renderer) await build(rendererConfig(root, out, manifest.renderer))
    if (manifest.main) await build(mainConfig(root, out, manifest.main, nativePackages))
  } finally {
    if (nodeEnv === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = nodeEnv
  }

  for (const name of nativePackages) copyPackage(name, root, out)
  writeJson(join(out, MANIFEST_FILE), {
    ...manifest,
    main: manifest.main && 'main.js',
    renderer: manifest.renderer && 'renderer.js',
    // Styles are found by the renderer half importing them, whatever the source manifest says.
    stylesheet: existsSync(join(out, 'renderer.css')) ? 'renderer.css' : undefined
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

function rendererConfig(root, outDir, entry) {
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
        fileName: () => 'renderer.js',
        cssFileName: 'renderer'
      }
    }
  }
}

function mainConfig(root, outDir, entry, nativePackages) {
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
        output: { format: 'es', entryFileNames: 'main.js', chunkFileNames: 'main-[hash].js' }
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
  const [pluginDir, outDir, ...rest] = process.argv.slice(2)
  if (!pluginDir || !outDir || rest.length > 0) {
    throw new Error('Usage: node scripts/build-plugin.mjs <plugin directory> <output directory>')
  }
  await buildPlugin(pluginDir, outDir)
}
