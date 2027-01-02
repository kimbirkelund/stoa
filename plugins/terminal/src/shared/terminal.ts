// The contract for terminal sessions (RTM-*), shared by the backend (owner of
// the processes) and the frontend (creator of the sessions).

export interface TerminalSpawnOptions {
  /** Chosen by the creator, so it can listen for output before the process starts. */
  id: string
  command: string
  args?: string[]
  /** Defaults to the user's home directory (RTM-2). */
  cwd?: string
  /**
   * The id of the layout node the process is for. Without `env`, the process gets the environment
   * that the host builds for that node (RTM-27).
   */
  node?: string
  /** The complete environment; defaults to that of `node`, else the application's own (RTM-2). */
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
