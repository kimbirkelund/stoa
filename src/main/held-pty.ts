import type { Pty } from './terminals'

// On Windows node-pty queues requests until the first output and then runs them
// inside a socket event, where one that throws is an uncaught exception. This
// holds them back instead and runs each on its own.
//
// They run a turn after the first output: node-pty reports that output before it
// marks itself ready, both in the same event.
export function holdUntilOutput(pty: Omit<Pty, 'forceKill' | 'close'>, terminate: () => void): Pty {
  let held: (() => void)[] | null = []
  let exited = false

  function request(run: () => void): void {
    if (held) held.push(run)
    else run()
  }

  function release(): void {
    const requests = held ?? []
    held = null
    for (const run of requests) {
      try {
        run()
      } catch {
        // No effect, as for a process that has ended (RTM-9).
      }
    }
  }

  pty.onData(() => {
    if (held) setImmediate(release)
  })
  pty.onExit(() => {
    exited = true
    held = null
  })

  return {
    write: (data) => request(() => pty.write(data)),
    resize: (cols, rows) => request(() => pty.resize(cols, rows)),
    kill: () => request(() => pty.kill()),
    // Needed when kill is still held, for want of output, but also after it was
    // passed on: node-pty then closes the pseudo-console at once, but terminates
    // the process only when a helper has answered, up to 5 s later. It also reports
    // an exit with a delay, in which the pid may be reused; that small risk of
    // terminating another process is accepted.
    forceKill: () => {
      if (!exited) terminate()
    },
    // kill closes the pseudo-console already.
    close: () => {},
    onData: (listener) => pty.onData(listener),
    onExit: (listener) => pty.onExit(listener)
  }
}
