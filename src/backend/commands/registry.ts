import { applicable, type CommandDef } from '../../shared/commands'
import { ControlError, PROTOCOL_REQUESTS } from '../../shared/controlProtocol'
import { validateArgs, type Args } from '../../shared/params'

/**
 * Carries a command out; what it returns, or resolves to, is the result. It gets checked arguments,
 * and the id of an existing node of a fitting type if the scope is `node`. Throw a `ControlError` to
 * answer with a code.
 */
export type CommandHandler = (args: Args, node?: string) => unknown

// The commands of the process, from any source: they come and go while it runs (RCM-2). It knows
// nothing of layouts, and learns the type of a node through the function it is given (RCM-4).
export class CommandRegistry {
  private readonly commands = new Map<string, { def: CommandDef; handler: CommandHandler }>()

  /** `typeOfNode` gives the type of the node with an id; undefined if there is none. */
  constructor(private readonly typeOfNode: (id: string) => string | undefined) {}

  /** Throws if the id is taken, by another command or by a request of the protocol (RCM-3). */
  register(def: CommandDef, handler: CommandHandler): void {
    if (PROTOCOL_REQUESTS.some((name) => name === def.id)) {
      throw new Error(`"${def.id}" is a request of the protocol and cannot name a command.`)
    }
    if (this.commands.has(def.id)) throw new Error(`The command "${def.id}" is registered already.`)
    this.commands.set(def.id, { def, handler })
  }

  unregister(id: string): void {
    this.commands.delete(id)
  }

  /** All commands (RCM-5), or those that can be run on a node (RCM-6). */
  list(node?: string): CommandDef[] {
    const defs = [...this.commands.values()].map(({ def }) => def)
    return node === undefined ? defs : applicable(defs, this.existingType(node))
  }

  /** Runs a command if the request passes every check, in the order of RCM-13; else throws. */
  run(id: string, node: string | undefined, args: unknown): unknown {
    const command = this.commands.get(id)
    if (!command) throw new ControlError('unknown-command', `Unknown command: ${id}`)
    const { def, handler } = command

    if (def.scope === 'node') {
      if (node === undefined) {
        throw new ControlError('invalid-args', `The command "${id}" needs a node to act on.`)
      }
      const type = this.existingType(node)
      if (!def.nodeTypes.includes(type)) {
        throw new ControlError(
          'wrong-node-type',
          `The command "${id}" does not apply to "${node}", a node of type "${type}".`
        )
      }
    } else if (node !== undefined) {
      throw new ControlError('invalid-args', `The command "${id}" does not take a node.`)
    }

    const validation = validateArgs(def.params, args)
    if (!validation.ok) throw new ControlError('invalid-args', validation.message)
    return handler(validation.args, node)
  }

  private existingType(node: string): string {
    const type = this.typeOfNode(node)
    if (type === undefined) throw new ControlError('unknown-node', `There is no node "${node}".`)
    return type
  }
}
