import { FitAddon } from '@xterm/addon-fit'
import { Terminal, type ITheme } from '@xterm/xterm'
import type { TerminalApi } from '../shared/terminal'

export interface TerminalCommand {
  command: string
  args?: string[]
}

export type TerminalStatus =
  { kind: 'running' } | { kind: 'exited'; code: number } | { kind: 'failed'; message: string }

const FONT_FAMILY = "Menlo, Consolas, 'DejaVu Sans Mono', monospace"
const FONT_SIZE = 13

/**
 * One process and its screen (RTM-16). It lives apart from the view: the view attaches the screen
 * while it is shown, and output is taken in all the time (RTM-21).
 */
export class TerminalSession {
  /** The command as the user would type it (RTM-23). */
  readonly commandLine: string

  // Never a section id: those come back while an earlier process may still be ending.
  private readonly id = crypto.randomUUID()
  private readonly term = new Terminal({
    fontFamily: FONT_FAMILY,
    fontSize: FONT_SIZE,
    // xterm's own handler opens a window at the link's address, which any process can print.
    linkHandler: { activate: () => {} }
  })
  private readonly fitAddon = new FitAddon()
  private readonly unsubscribe: (() => void)[]
  private readonly listeners = new Set<() => void>()
  private readonly started: Promise<void>
  private currentStatus: TerminalStatus = { kind: 'running' }
  /** The size the process has. */
  private size: { cols: number; rows: number }
  /** The process has been started, so it can be resized. */
  private resizable = false
  private disposed = false

  constructor(
    private readonly api: TerminalApi,
    /** The layout node the process is for (RTM-27). */
    private readonly node: string,
    { command, args = [] }: TerminalCommand
  ) {
    this.commandLine = [command, ...args].join(' ')
    this.term.loadAddon(this.fitAddon)
    this.size = { cols: this.term.cols, rows: this.term.rows }

    // Before the process starts: a shell can ask for the cursor position first thing and wait for the
    // answer, which xterm gives through onData, with or without a view.
    const write = (data: string): void => {
      if (this.currentStatus.kind === 'running') api.write(this.id, data)
    }
    this.term.onData(write)
    // Mouse reports in the oldest encoding (RTM-19).
    this.term.onBinary(write)
    this.unsubscribe = [
      api.onData(({ id, data }) => {
        if (id === this.id) this.term.write(data)
      }),
      api.onExit(({ id, exitCode }) => {
        if (id === this.id) this.end({ kind: 'exited', code: exitCode })
      })
    ]
    this.started = this.start(command, args)
  }

  get status(): TerminalStatus {
    return this.currentStatus
  }

  /** Listen for changes of `status`; returns the unsubscribe function. */
  readonly onStatus = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Shows the screen in `view`, which must be in the document. */
  attach(view: HTMLElement): void {
    if (this.disposed) return
    if (this.term.element) view.append(this.term.element)
    else this.term.open(view)
  }

  /** Takes the screen out of its view and keeps it. */
  detach(): void {
    if (this.disposed) return
    this.term.blur()
    this.term.element?.remove()
  }

  /** Fits the screen, and with it the process, to the view (RTM-20). Nothing without a sized view. */
  fit(): void {
    const view = this.term.element?.parentElement
    if (this.disposed || !view?.clientWidth || !view.clientHeight) return
    this.fitAddon.fit()
    this.sendSize()
  }

  setTheme(theme: ITheme): void {
    if (!this.disposed) this.term.options.theme = theme
  }

  /** Ends the process, if it runs, and frees the screen (RTM-22). */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const unsubscribe of this.unsubscribe) unsubscribe()
    this.listeners.clear()
    this.term.dispose()
    void this.kill()
  }

  private async start(command: string, args: string[]): Promise<void> {
    try {
      await this.api.create({ id: this.id, node: this.node, command, args, ...this.size })
      this.resizable = true
      if (!this.disposed) this.sendSize()
    } catch (error) {
      this.end({ kind: 'failed', message: error instanceof Error ? error.message : String(error) })
    }
  }

  // Waits for the start, since there is nothing to kill before it.
  private async kill(): Promise<void> {
    await this.started
    if (this.currentStatus.kind !== 'running') return
    try {
      await this.api.kill(this.id)
    } catch (error) {
      console.error('Ending a terminal process failed', error)
    }
  }

  private sendSize(): void {
    const { cols, rows } = this.term
    if (!this.resizable || this.currentStatus.kind !== 'running') return
    if (cols === this.size.cols && rows === this.size.rows) return
    this.size = { cols, rows }
    this.api.resize(this.id, cols, rows)
  }

  private end(status: TerminalStatus): void {
    this.currentStatus = status
    if (!this.disposed) this.term.options.disableStdin = true
    for (const listener of [...this.listeners]) listener()
  }
}
