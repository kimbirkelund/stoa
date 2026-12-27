import type { MainPlugin } from '@stoa/plugin-api/main'
import terminal from 'stoa-plugin-terminal/main'
import terminalManifest from 'stoa-plugin-terminal/manifest'
import type { BuiltinPlugin } from '../shared/builtinPlugin'

/**
 * The main halves of the plugins shipped with the app. This is the only file of the main process that
 * may import plugin packages (see docs/architecture.md).
 */
export const builtinPlugins: readonly BuiltinPlugin<MainPlugin>[] = [
  { manifest: terminalManifest, half: terminal }
]
