import { parseManifest } from '@stoa/plugin-api/shared'

/** One half of a plugin shipped with the app, with the content of the plugin's manifest. */
export interface BuiltinPlugin<Half extends { id: string }> {
  manifest: unknown
  half: Half
}

/**
 * The halves, ready to be activated. Throws at the first plugin whose manifest is invalid (RPL-2) or
 * has another id than the half (RPL-23).
 */
export function checkedHalves<Half extends { id: string }>(
  plugins: readonly BuiltinPlugin<Half>[]
): Half[] {
  return plugins.map(({ manifest, half }) => {
    const { id } = parseManifest(manifest)
    if (half.id !== id) {
      throw new Error(`The plugin half with id "${half.id}" belongs to a manifest with id "${id}".`)
    }
    return half
  })
}
