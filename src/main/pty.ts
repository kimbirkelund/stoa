import { homedir } from 'node:os'
import { spawn } from 'node-pty'
import { assertDirectory, isExecutableFile, resolveCommand } from './command-lookup'
import { holdUntilOutput } from './held-pty'
import { withDefaults, type Pty, type PtyOptions } from './terminals'

// Starts a process on a real pseudo-terminal. Throws if the working directory
// or the command does not exist (RTM-3).
export function createPty(options: PtyOptions): Pty {
  const { command, args, cwd, env, cols, rows } = withDefaults(options, {
    home: homedir(),
    env: process.env
  })
  assertDirectory(cwd)
  const file = resolveCommand(command, {
    cwd,
    env,
    platform: process.platform,
    isExecutable: isExecutableFile
  })
  const pty = spawn(file, args, { cwd, env, cols, rows })
  const requests: Omit<Pty, 'forceKill' | 'close'> = {
    write: (data) => pty.write(data),
    resize: (cols, rows) => pty.resize(cols, rows),
    kill: () => pty.kill(),
    onData: (listener) => void pty.onData(listener),
    onExit: (listener) => void pty.onExit(listener)
  }

  // Windows has no signals: kill terminates the process there.
  if (process.platform === 'win32') {
    return holdUntilOutput(requests, () => process.kill(pty.pid))
  }
  // Elsewhere kill sends SIGHUP, which a process can ignore. SIGKILL goes to its
  // whole process group, which it leads: children inherit ignoring SIGHUP.
  return {
    ...requests,
    forceKill: () => void process.kill(-pty.pid, 'SIGKILL'),
    // node-pty has this method, but leaves it out of its types.
    close: () => (pty as unknown as { destroy(): void }).destroy()
  }
}
