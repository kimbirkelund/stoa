// Builds every plugin under plugins/ into out/plugins/<id>/, from where the app ships them.
import { existsSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { buildPlugin, MANIFEST_FILE, readManifest } from '../platform/tools/build-plugin.mjs'

const source = fileURLToPath(new URL('../plugins', import.meta.url))
const output = fileURLToPath(new URL('../out/plugins', import.meta.url))

// Also removes plugins that no longer exist.
rmSync(output, { recursive: true, force: true })

for (const name of readdirSync(source)) {
  const pluginDir = join(source, name)
  // A directory without a manifest is what a switch of branches leaves of a plugin.
  if (!existsSync(join(pluginDir, MANIFEST_FILE))) continue
  await buildPlugin(pluginDir, join(output, readManifest(pluginDir).id))
}
