import type { MainPlugin } from '@stoa/plugin-api/main'
import type { BuiltinPlugin } from '../shared/builtinPlugin'

/**
 * The main halves of the plugins shipped with the app; none has one yet. This is the only file of
 * the main process that may import plugin packages (see docs/architecture.md).
 */
export const builtinPlugins: readonly BuiltinPlugin<MainPlugin>[] = []
