import type {
  TerminalApi,
  TerminalData,
  TerminalExit,
  TerminalSpawnOptions
} from '../../../shared/terminal'

export interface FakeTerminalApi extends TerminalApi {
  /** The calls made, in order. */
  readonly created: TerminalSpawnOptions[]
  readonly written: { id: string; data: string }[]
  readonly resized: { id: string; cols: number; rows: number }[]
  readonly killed: string[]
  /** All that was written to the session, as one string. */
  input: (id?: string) => string
  /** Output of a session's process; the latest session when no id is given. */
  pushData: (data: string, id?: string) => void
  /** The end of a session's process; the latest session when no id is given. */
  pushExit: (exitCode: number, id?: string) => void
}

/** A `TerminalApi` without processes, for stories and tests. `start` is what `create` waits for. */
export function fakeTerminalApi(start: () => Promise<void> = () => Promise.resolve()) {
  const dataListeners = new Set<(event: TerminalData) => void>()
  const exitListeners = new Set<(event: TerminalExit) => void>()
  const latest = (): string => fake.created.at(-1)?.id ?? ''
  const fake: FakeTerminalApi = {
    created: [],
    written: [],
    resized: [],
    killed: [],
    create: (options) => {
      fake.created.push(options)
      return start()
    },
    write: (id, data) => void fake.written.push({ id, data }),
    resize: (id, cols, rows) => void fake.resized.push({ id, cols, rows }),
    kill: (id) => {
      fake.killed.push(id)
      return Promise.resolve()
    },
    onData: (listener) => {
      dataListeners.add(listener)
      return () => dataListeners.delete(listener)
    },
    onExit: (listener) => {
      exitListeners.add(listener)
      return () => exitListeners.delete(listener)
    },
    input: (id = latest()) =>
      fake.written
        .filter((call) => call.id === id)
        .map((call) => call.data)
        .join(''),
    pushData: (data, id = latest()) => dataListeners.forEach((listener) => listener({ id, data })),
    pushExit: (exitCode, id = latest()) =>
      exitListeners.forEach((listener) => listener({ id, exitCode }))
  }
  return fake
}
