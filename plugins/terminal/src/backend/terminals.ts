import type { ClientId } from '@stoa/plugin-api/shared'
import type { TerminalData, TerminalExit, TerminalSpawnOptions } from '../shared/terminal'

export type PtyOptions = Omit<TerminalSpawnOptions, 'id' | 'node'>
export type PtyExit = Omit<TerminalExit, 'id'>

/** One process on its own pseudo-terminal. */
export interface Pty {
  write(data: string): void
  resize(cols: number, rows: number): void
  /** Asks the process to end; it may ignore that. */
  kill(): void
  /** Ends a process that is still there after `kill`. */
  forceKill(): void
  /** Closes the pseudo-terminal, which hangs up a process that may not be signalled. */
  close(): void
  onData(listener: (data: string) => void): void
  onExit(listener: (exit: PtyExit) => void): void
}

/** Starts a process on a new pseudo-terminal; throws if it cannot be started. */
export type PtyFactory = (options: PtyOptions) => Pty

type Environment = Record<string, string | undefined>

// RTM-2: what a session gets when its creator leaves it out.
export function withDefaults(
  options: PtyOptions,
  app: { home: string; env: Environment }
): Omit<PtyOptions, 'env'> & { args: string[]; cwd: string; env: Environment } {
  return {
    ...options,
    args: options.args ?? [],
    cwd: options.cwd ?? app.home,
    env: options.env ?? app.env
  }
}

// What describes the terminal that the application was started from, such as tmux. node-pty
// (`unixTerminal.js`) removes these itself only when `env === process.env`, which the environment
// of a node, a copy, never is.
const OUTER_TERMINAL_VARIABLES = [
  'TMUX',
  'TMUX_PANE',
  'STY',
  'WINDOW',
  'WINDOWID',
  'TERMCAP',
  'COLUMNS',
  'LINES'
]

/** The environment of a node without what describes an outer terminal, which Windows keeps. */
export function withoutOuterTerminal(
  env: Record<string, string>,
  platform: NodeJS.Platform
): Record<string, string> {
  if (platform === 'win32') return env
  return Object.fromEntries(
    Object.entries(env).filter(([name]) => !OUTER_TERMINAL_VARIABLES.includes(name))
  )
}

/** Receives what sessions report, with the owner that created the session. */
export interface TerminalCallbacks {
  onData(ownerId: ClientId, event: TerminalData): void
  onExit(ownerId: ClientId, event: TerminalExit): void
}

/** How long a process gets to end by itself, such as a shell saving its history. */
export const KILL_GRACE_MS = 2000

/**
 * How long to wait for an exit to be reported, once after forcing the process and
 * once more after closing its pseudo-terminal. A normal quit before that report
 * crashes or hangs, as node-pty is still waiting for the process.
 */
export const EXIT_REPORT_MS = 1000

interface Session {
  ownerId: ClientId
  pty: Pty
  /** Set once the session is being ended; resolves on exit, or when given up on. */
  ending?: Promise<void>
  /** Resolves `ending` and calls off what is still to be done for it. */
  ended?: () => void
  exited: boolean
  /** The pseudo-terminal is closed, although the process has not exited. */
  closed: boolean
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
    private readonly callbacks: TerminalCallbacks,
    private readonly nodeEnvironment: (node: string) => Record<string, string>
  ) {}

  // RTM-1: start a session for an owner. Rejects if the id is in use (RTM-4) or
  // the command cannot be started (RTM-3).
  create(ownerId: ClientId, options: TerminalSpawnOptions): Promise<void> {
    // The executor runs at once, and a throw in it rejects the promise.
    return new Promise((resolve) => {
      this.start(ownerId, options)
      resolve()
    })
  }

  private start(ownerId: ClientId, { id, node, ...options }: TerminalSpawnOptions): void {
    if (this.sessions.has(id)) throw new Error(`The terminal session id "${id}" is already in use.`)
    // Requests come over IPC unchecked.
    if (node !== undefined && typeof node !== 'string') {
      throw new Error('The node id of a terminal session must be a string.')
    }

    // RTM-27. Built now, not earlier: the workspace can be opened after the plugin is activated.
    const env = options.env ?? (node === undefined ? undefined : this.nodeEnvironment(node))
    const pty = this.createPty({
      ...options,
      ...(env && { env }),
      cols: atLeastOne(options.cols),
      rows: atLeastOne(options.rows)
    })
    const session: Session = { ownerId, pty, exited: false, closed: false }
    this.sessions.set(id, session)

    pty.onData((data) => this.callbacks.onData(ownerId, { id, data }))
    pty.onExit((exit) => {
      this.sessions.delete(id)
      session.exited = true
      session.ended?.()
      this.callbacks.onExit(ownerId, { id, ...exit })
    })
  }

  // A process can exit at any moment, so an unknown id is ignored (RTM-9).
  // Requests come over IPC unchecked, so one with unusable values is dropped.
  write(id: string, data: string): void {
    if (typeof data !== 'string') return
    ignoreFailure(() => this.openPty(id)?.write(data))
  }

  resize(id: string, cols: number, rows: number): void {
    if (!Number.isFinite(cols) || !Number.isFinite(rows)) return
    ignoreFailure(() => this.openPty(id)?.resize(atLeastOne(cols), atLeastOne(rows)))
  }

  // Once closed, a pseudo-terminal must not be used: its file descriptor may by
  // then belong to that of another session.
  private openPty(id: string): Pty | undefined {
    const session = this.sessions.get(id)
    return session?.closed ? undefined : session?.pty
  }

  // RTM-10. The session stays, and its id in use, until its process has exited.
  kill(id: string): void {
    const session = this.sessions.get(id)
    if (session) void this.end(session)
  }

  // Asks the process to end; if it is still there after the grace period, forces
  // it (RTM-14); and if that fails too, closes its pseudo-terminal (RTM-15).
  // Resolves when it has exited, or when it is given up on.
  private end(session: Session): Promise<void> {
    session.ending ??= new Promise((resolve) => {
      let timer = setTimeout(() => {
        ignoreFailure(() => session.pty.forceKill())
        timer = setTimeout(() => {
          session.closed = true
          ignoreFailure(() => session.pty.close())
          timer = setTimeout(resolve, EXIT_REPORT_MS)
        }, EXIT_REPORT_MS)
      }, KILL_GRACE_MS)
      session.ended = () => {
        clearTimeout(timer)
        resolve()
      }
      ignoreFailure(() => session.pty.kill())
    })
    return session.ending
  }

  // RTM-12: the owner is gone.
  killOwner(ownerId: ClientId): void {
    for (const session of [...this.sessions.values()]) {
      if (session.ownerId === ownerId) void this.end(session)
    }
  }

  // RTM-13: the application quits. Resolves, in bounded time, to whether every
  // process has exited; if not, some were given up on and are still there.
  async killAll(): Promise<boolean> {
    const sessions = [...this.sessions.values()]
    await Promise.all(sessions.map((session) => this.end(session)))
    return sessions.every((session) => session.exited)
  }
}
