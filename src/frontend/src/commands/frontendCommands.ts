// Carries out the commands that act only in the window (RCM-21), on the deck that it shows.
// Unit-tested in frontendCommands.test.ts.
import type { CommandsApi, WindowCommandRequest } from '../../../shared/api'
import { ControlError, failureResponse, successResponse } from '../../../shared/controlProtocol'
import type { ScrollDirection, SectionDeckHandle } from '../components/SectionDeck'

/** The deck that the window shows. */
export interface ShownDeck {
  /** The id of its `sections` node; undefined when no deck is shown. */
  id: string | undefined
  /** Its handle, as a ref holds it. */
  handle: { readonly current: SectionDeckHandle | null }
}

/** Answers each command that `source` asks for. Returns a function that ends it. */
export function serveFrontendCommands(source: CommandsApi, shown: ShownDeck): () => void {
  return source.subscribe((request) => {
    try {
      run(request, shown)
      source.answer(successResponse(request.id, null))
    } catch (error) {
      const code = error instanceof ControlError ? error.code : 'command-failed'
      const message = error instanceof Error ? error.message : String(error)
      source.answer(failureResponse(request.id, code, message))
    }
  })
}

function run({ command, node, args }: WindowCommandRequest, { id, handle }: ShownDeck): void {
  const deck = handle.current
  // RCM-27
  if (node !== id || !deck) {
    throw new ControlError('not-shown', `The window does not show "${node}".`)
  }
  switch (command) {
    case 'sections.scroll':
      // The backend has checked it (RCM-22).
      return deck.scrollBy(args.direction as ScrollDirection)
    case 'sections.enterContent':
      return deck.enterContent()
    case 'sections.leaveContent':
      return deck.leaveContent()
    default:
      throw new ControlError('unknown-command', `The window has no command "${command}".`)
  }
}
