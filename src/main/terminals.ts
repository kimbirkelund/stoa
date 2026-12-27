import type { TerminalData, TerminalExit, TerminalSpawnOptions } from '../shared/terminal'

export type PtyOptions = Omit<TerminalSpawnOptions, 'id'>
export type PtyExit = Omit<TerminalExit, 'id'>

/** One process on its own pseudo-terminal. */
export interface Pty {
  write(data: string): void
  resize(cols: number, rows: number): void
  kill(): void
  onData(listener: (data: string) => void): void
  onExit(listener: (exit: PtyExit) => void): void
}

/** Starts a process on a new pseudo-terminal; throws if it cannot be started. */
export type PtyFactory = (options: PtyOptions) => Pty

/** Receives what sessions report, with the owner that created the session. */
export interface TerminalCallbacks {
  onData(ownerId: number, event: TerminalData): void
  onExit(ownerId: number, event: TerminalExit): void
}

interface Session {
  ownerId: number
  pty: Pty
}

// RTM-8: a pseudo-terminal has at least one column and one row.
function atLeastOne(size: number): number {
  return Math.max(1, size)
}

// Between a process ending and its exit being reported, a pseudo-terminal may
// throw. The request then has no effect, as for a session that is gone (RTM-9).
function ignoreFailure(request: () => void): void {
  try {
    request()
  } catch {
    // The exit report ends the session.
  }
}

// The rules for terminal sessions (RTM-*). The pseudo-terminal is injected, so
// they can be unit-tested without starting a process.
export class TerminalSessions {
  private readonly sessions = new Map<string, Session>()

  constructor(
    private readonly createPty: PtyFactory,
    private readonly callbacks: TerminalCallbacks
  ) {}

  // RTM-1: start a session for an owner. Rejects if the id is in use (RTM-4) or
  // the command cannot be started (RTM-3).
  create(ownerId: number, options: TerminalSpawnOptions): Promise<void> {
    // The executor runs at once, and a throw in it rejects the promise.
    return new Promise((resolve) => {
      this.start(ownerId, options)
      resolve()
    })
  }

  private start(ownerId: number, { id, ...options }: TerminalSpawnOptions): void {
    if (this.sessions.has(id)) throw new Error(`The terminal session id "${id}" is already in use.`)

    const pty = this.createPty({
      ...options,
      cols: atLeastOne(options.cols),
      rows: atLeastOne(options.rows)
    })
    this.sessions.set(id, { ownerId, pty })

    pty.onData((data) => this.callbacks.onData(ownerId, { id, data }))
    pty.onExit((exit) => {
      this.sessions.delete(id)
      this.callbacks.onExit(ownerId, { id, ...exit })
    })
  }

  // A process can exit at any moment, so an unknown id is ignored (RTM-9).
  write(id: string, data: string): void {
    ignoreFailure(() => this.sessions.get(id)?.pty.write(data))
  }

  resize(id: string, cols: number, rows: number): void {
    ignoreFailure(() => this.sessions.get(id)?.pty.resize(atLeastOne(cols), atLeastOne(rows)))
  }

  // The session stays, and its id in use, until its process has exited.
  kill(id: string): void {
    ignoreFailure(() => this.sessions.get(id)?.pty.kill())
  }

  // RTM-12: the owner is gone.
  killOwner(ownerId: number): void {
    for (const [id, session] of [...this.sessions]) {
      if (session.ownerId === ownerId) this.kill(id)
    }
  }

  // RTM-13: the application quits.
  killAll(): void {
    for (const id of [...this.sessions.keys()]) this.kill(id)
  }
}
