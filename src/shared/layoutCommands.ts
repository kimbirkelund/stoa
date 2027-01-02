// The commands of the layout: one for each operation of each layout type (RCM-16).
// Unit-tested in layoutCommands.test.ts; no DOM, no React.
import type { CommandDef } from './commands'
import type { LayoutTypeDef } from './layout'

/** The command `<type>.<operation>` for each operation that the layout types declare. */
export function commandsOf(layoutTypes: Iterable<LayoutTypeDef>): CommandDef[] {
  return [...layoutTypes].flatMap(({ type, operations }) =>
    Object.entries(operations).map(([name, { description, params }]): CommandDef => ({
      id: `${type}.${name}`,
      description,
      scope: 'node',
      nodeTypes: [type],
      params,
      runsIn: 'backend'
    }))
  )
}
