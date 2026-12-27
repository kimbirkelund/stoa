/** Something that must end before the application quits. */
export interface QuitTask {
  /** Whether there is nothing to wait for. */
  readonly isDone: boolean
  /** Ends it; rejects if something is left that a normal quit could hang on. */
  end(): Promise<void>
}

// Holds the quit until every task has ended (RPL-19), then quits again;
// by then there is nothing to wait for. If a task fails (RPL-20), a
// normal quit could hang, so the process is ended by force instead.
export class QuitHold {
  private ending = false

  constructor(
    private readonly tasks: readonly QuitTask[],
    private readonly app: { quit(): void; forceQuit(): void }
  ) {}

  // Whether a quit is being held. The app is on its way out, so nothing new should
  // start, such as a window whose plugins have already shut down.
  get isEnding(): boolean {
    return this.ending
  }

  // For will-quit. Not before-quit: a window can still cancel the quit after that.
  onWillQuit(event: { preventDefault(): void }): void {
    const tasks = this.tasks.filter((task) => !task.isDone)
    if (tasks.length === 0 && !this.ending) return
    event.preventDefault()
    if (this.ending) return
    this.ending = true
    void this.end(tasks)
  }

  private async end(tasks: QuitTask[]): Promise<void> {
    // Electron ignores a quit made before will-quit is over, microtasks included, so
    // also tasks that end at once take a turn of the event loop.
    const eventOver = new Promise((resolve) => setImmediate(resolve))
    const results = await Promise.allSettled(tasks.map((task) => task.end()))
    await eventOver
    this.ending = false
    const failures = results.filter((result) => result.status === 'rejected')
    for (const { reason } of failures) console.error('Could not quit normally.', reason)
    if (failures.length === 0) this.app.quit()
    else this.app.forceQuit()
  }
}
