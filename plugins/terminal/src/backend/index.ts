import type { BackendPlugin } from '@stoa/plugin-api/backend'
import type { TerminalSpawnOptions } from '../shared/terminal'
import { createPty } from './pty'
import { TerminalSessions, withoutOuterTerminal } from './terminals'

// A session is owned by the window that created it: that is where its output and
// exit go (RTM-6, RTM-11), unless it is gone. The sessions drop unusable values.
const plugin: BackendPlugin = {
  id: 'terminal',
  activate: (host) => {
    const sessions = new TerminalSessions(
      createPty,
      {
        onData: (owner, event) => host.emit(owner, 'data', event),
        onExit: (owner, event) => host.emit(owner, 'exit', event)
      },
      (node) => withoutOuterTerminal(host.processEnvironment(node), process.platform)
    )

    host.handle('create', (client, options) =>
      sessions.create(client, options as TerminalSpawnOptions)
    )
    host.handle('kill', (_client, id) => sessions.kill(id as string))
    host.on('write', (_client, id, data) => sessions.write(id as string, data as string))
    host.on('resize', (_client, id, cols, rows) =>
      sessions.resize(id as string, cols as number, rows as number)
    )
    // RTM-12
    host.onClientGone((client) => sessions.killOwner(client))

    return {
      // RTM-13, RTM-15: node-pty waits for a process that could not be ended while Node is torn down,
      // so a normal quit would hang. Rejecting makes the host end itself by force, which skips that.
      shutdown: async () => {
        if (!(await sessions.killAll())) throw new Error('A terminal process could not be ended.')
      }
    }
  }
}

export default plugin
