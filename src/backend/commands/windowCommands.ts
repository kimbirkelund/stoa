import type { WindowCommandRequest } from '../../shared/api'
import { windowOnlyCommands } from '../../shared/commands'
import { ControlError, parseResponse, type ControlErrorCode } from '../../shared/controlProtocol'
import type { Args } from '../../shared/params'
import type { CommandRegistry } from './registry'

/** How long the window has to answer a command after it was sent (RCM-28). */
export const ANSWER_LIMIT_MS = 5000

/** What running a command in the window needs from the app. */
export interface CommandWindow {
  /** Resolves once the window is there. */
  readonly windowsReady: Promise<void>
  /** Whether the app is on its way out. */
  isQuitting(): boolean
  send(request: WindowCommandRequest): void
}

interface Waiting {
  resolve(result: unknown): void
  reject(error: unknown): void
  /** Runs from when the command was sent. */
  timer?: ReturnType<typeof setTimeout>
}

// Runs the window-only commands (RCM-21) in the window of the process: sends each with an id of its
// own and waits for the answer with that id.
export class WindowCommands {
  private lastId = 0
  /** The commands without an answer, sent or not, by id. */
  private readonly waiting = new Map<number, Waiting>()

  constructor(private readonly window: CommandWindow) {}

  registerIn(registry: Pick<CommandRegistry, 'register'>): void {
    for (const def of windowOnlyCommands) {
      registry.register(def, (args, node) => {
        if (def.id === 'sections.scroll') checkDirection(args.direction)
        // A command with the scope `node` always gets one.
        return this.run(def.id, node!, args)
      })
    }
  }

  /** Resolves to the result that the window answers; rejects with its error, `timeout` or `quitting`. */
  run(command: string, node: string, args: Args): Promise<unknown> {
    if (this.window.isQuitting()) return Promise.reject(quittingError())
    const id = ++this.lastId
    return new Promise((resolve, reject) => {
      const waiting: Waiting = { resolve, reject }
      this.waiting.set(id, waiting)
      this.window.windowsReady
        .then(() => {
          // The quit has started while it waited for the window.
          if (!this.waiting.has(id)) return
          this.window.send({ id, command, node, args })
          waiting.timer = setTimeout(() => {
            this.take(id)?.reject(
              new ControlError('timeout', `The window did not answer the command "${command}".`)
            )
          }, ANSWER_LIMIT_MS)
        })
        .catch((error: unknown) => this.take(id)?.reject(error))
    })
  }

  /** Takes an answer of the window; drops one that is malformed or that no command waits for. */
  answered(message: unknown): void {
    const response = parseResponse(message)
    if (typeof response?.id !== 'number') return
    const waiting = this.take(response.id)
    if (response.ok) waiting?.resolve(response.result)
    else {
      const { code, message: text } = response.error
      waiting?.reject(new ControlError(code as ControlErrorCode, text))
    }
  }

  /** Answers every command that still waits, for the window or for its answer (RCM-29). */
  quitStarted(): void {
    for (const id of [...this.waiting.keys()]) this.take(id)?.reject(quittingError())
  }

  private take(id: number): Waiting | undefined {
    const waiting = this.waiting.get(id)
    clearTimeout(waiting?.timer)
    this.waiting.delete(id)
    return waiting
  }
}

const quittingError = (): ControlError => new ControlError('quitting', 'The app is quitting.')

// RCM-22
function checkDirection(direction: unknown): void {
  if (direction === 'left' || direction === 'right') return
  throw new ControlError('invalid-args', 'The argument "direction" must be "left" or "right".')
}
