import type { CommandDef } from '../shared/commands'
import { ControlError } from '../shared/controlProtocol'
import { LAYOUT_TYPES, type Envelope } from '../shared/layout'
import { commandsOf } from '../shared/layoutCommands'
import type { CommandRegistry } from './commands/registry'
import type { LayoutStore } from './layout'

// The commands of the layout, registered as any other source registers its own (RCM-4).

const getLayout: CommandDef = {
  id: 'layout.get',
  description: 'Get the root node of the layout, with its children nested in it.',
  scope: 'workspace',
  nodeTypes: [],
  params: [],
  runsIn: 'backend'
}

/** Registers `layout.get` (RCM-15) and one command per operation of each layout type (RCM-16). */
export function registerLayoutCommands(
  registry: Pick<CommandRegistry, 'register'>,
  layout: LayoutStore
): void {
  registry.register(getLayout, () => layout.get().root)
  for (const layoutType of LAYOUT_TYPES.values()) {
    for (const def of commandsOf([layoutType])) {
      const op = def.id.slice(`${layoutType.type}.`.length)
      // A command with the scope `node` always gets one.
      registry.register(def, (args, node) => run(layout, { node: node!, op, args }))
    }
  }
}

/** The answer of a layout command (RCM-18); throws if the layout refuses it (RCM-19). */
function run(layout: LayoutStore, envelope: Envelope): { changed: boolean; created?: string } {
  const before = layout.get()
  const result = layout.applyFromBackend(envelope)
  if (result.ok) {
    const { state, created } = result
    return { changed: state !== before, ...(created !== undefined && { created }) }
  }
  if (result.reason === 'refused') throw new ControlError('refused', result.message)
  throw new Error(`The operation "${envelope.op}" could not be carried out.`)
}
