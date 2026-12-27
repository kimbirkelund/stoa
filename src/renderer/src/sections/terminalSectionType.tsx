import type { TerminalApi } from '../../../shared/terminal'
import { TerminalSection } from '../components/TerminalSection'
import { TerminalSession, type TerminalCommand } from '../terminal/session'
import type { SectionType } from '@stoa/plugin-api/renderer'

/** What every terminal section runs (RTM-16). */
const COMMAND: TerminalCommand = { command: 'pwsh', args: ['-NoLogo'] }

/** Sections that each run a shell of their own through `api`. */
export function terminalSectionType(api: TerminalApi): SectionType {
  return {
    id: 'terminal',
    label: 'terminal',
    defaultWidth: 640,
    minWidth: 240,
    create: () => {
      const session = new TerminalSession(api, COMMAND)
      return {
        render: ({ onRemove }) => <TerminalSection session={session} onRemove={onRemove} />,
        dispose: () => session.dispose()
      }
    }
  }
}
