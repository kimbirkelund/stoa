import type { TerminalApi } from '../shared/terminal'
import { TerminalSection } from './TerminalSection'
import { TerminalSession, type TerminalCommand } from './session'
import { reactContent } from '@stoa/plugin-api/react'
import type { SectionType } from '@stoa/plugin-api/frontend'

/** What every terminal section runs (RTM-16). */
const COMMAND: TerminalCommand = { command: 'pwsh', args: ['-NoLogo'] }

/** Sections that each run a shell of their own through `api`. */
export function terminalSectionType(api: TerminalApi): SectionType {
  return {
    id: 'terminal',
    label: 'terminal',
    defaultWidth: 640,
    minWidth: 240,
    create: (sectionId, { remove }) => {
      const session = new TerminalSession(api, sectionId, COMMAND)
      const content = reactContent(() => <TerminalSection session={session} onRemove={remove} />)
      return {
        ...content,
        dispose: () => {
          content.dispose()
          session.dispose()
        }
      }
    }
  }
}
