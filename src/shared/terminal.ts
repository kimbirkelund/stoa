// The contract for terminal sessions (RTM-*), shared by main (owner of the
// processes), preload (bridge) and renderer (creator of the sessions).

export interface TerminalSpawnOptions {
  /** Chosen by the creator, so it can listen for output before the process starts. */
  id: string
  command: string
  args?: string[]
  /** Defaults to the user's home directory (RTM-2). */
  cwd?: string
  /** The complete environment; defaults to the application's own (RTM-2). */
  env?: Record<string, string>
  cols: number
  rows: number
}

export interface TerminalData {
  id: string
  data: string
}

export interface TerminalExit {
  id: string
  exitCode: number
  signal?: number
}

export interface TerminalApi {
  /** Start a session (RTM-1); rejects if the command cannot be started or the id is in use. */
  create(options: TerminalSpawnOptions): Promise<void>
  write(id: string, data: string): void
  resize(id: string, cols: number, rows: number): void
  kill(id: string): Promise<void>
  /** Listen for output of the sessions created here; returns the unsubscribe function. */
  onData(listener: (event: TerminalData) => void): () => void
  /** Listen for exits of the sessions created here; returns the unsubscribe function. */
  onExit(listener: (event: TerminalExit) => void): () => void
}

// IPC channel names, shared so main and preload can't drift. `data` and `exit`
// are pushed from main; the others are requests from the renderer.
export const TERMINAL_CHANNELS = {
  create: 'terminal:create',
  write: 'terminal:write',
  resize: 'terminal:resize',
  kill: 'terminal:kill',
  data: 'terminal:data',
  exit: 'terminal:exit'
} as const
