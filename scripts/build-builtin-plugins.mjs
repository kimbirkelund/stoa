// Builds every plugin under plugins/ into out/plugins/<id>/, from where the app ships them:
//
//   node scripts/build-builtin-plugins.mjs [--version <semver>]
//
// `--version` replaces the versions that the manifests of the plugins state. A release passes the
// version of the app.
import { existsSync, readdirSync, realpathSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { parseArgs } from 'node:util'
import { buildPlugin, MANIFEST_FILE, readManifest } from '../platform/tools/build-plugin.mjs'

/** Builds each plugin in `source` into a directory of `output` named by its id. */
export async function buildBuiltinPlugins(source, output, { version } = {}) {
  // Also removes plugins that no longer exist.
  rmSync(output, { recursive: true, force: true })

  for (const name of readdirSync(source)) {
    const pluginDir = join(source, name)
    // A directory without a manifest is what a switch of branches leaves of a plugin.
    if (!existsSync(join(pluginDir, MANIFEST_FILE))) continue
    await buildPlugin(pluginDir, join(output, readManifest(pluginDir).id), { version })
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { version: { type: 'string' } } })
  const source = fileURLToPath(new URL('../plugins', import.meta.url))
  const output = fileURLToPath(new URL('../out/plugins', import.meta.url))
  await buildBuiltinPlugins(source, output, values)
}
