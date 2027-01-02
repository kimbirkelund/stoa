import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import type { ClientId } from '@stoa/plugin-api/shared'
import type { TerminalSpawnOptions } from '../shared/terminal'
import {
  EXIT_REPORT_MS,
  KILL_GRACE_MS,
  TerminalSessions,
  withDefaults,
  withoutOuterTerminal,
  type PtyExit,
  type PtyOptions
} from './terminals'

// Session rules (RTM-*) against a fake pseudo-terminal; the real one is covered
// by the system tier.
class FakePty {
  write = vi.fn<(data: string) => void>()
  resize = vi.fn<(cols: number, rows: number) => void>()
  kill = vi.fn<() => void>()
  forceKill = vi.fn<() => void>()
  close = vi.fn<() => void>()
  emitData: (data: string) => void = () => {}
  emitExit: (exit: PtyExit) => void = () => {}

  constructor(readonly options: PtyOptions) {}

  onData(listener: (data: string) => void): void {
    this.emitData = listener
  }

  onExit(listener: (exit: PtyExit) => void): void {
    this.emitExit = listener
  }
}

const OWNER = '1' as ClientId
const OTHER_OWNER = '2' as ClientId

let ptys: FakePty[]
const createPty = vi.fn<(options: PtyOptions) => FakePty>()
const onData = vi.fn()
const onExit = vi.fn()
const nodeEnvironment = vi.fn<(node: string) => Record<string, string>>()
let sessions: TerminalSessions

function options(id: string, overrides: Partial<TerminalSpawnOptions> = {}): TerminalSpawnOptions {
  return { id, command: 'pwsh', cols: 80, rows: 24, ...overrides }
}

async function start(id: string, ownerId = OWNER): Promise<FakePty> {
  await sessions.create(ownerId, options(id))
  return ptys[ptys.length - 1]
}

beforeEach(() => {
  vi.useFakeTimers()
  ptys = []
  vi.resetAllMocks()
  createPty.mockImplementation((ptyOptions) => {
    const pty = new FakePty(ptyOptions)
    ptys.push(pty)
    return pty
  })
  sessions = new TerminalSessions(createPty, { onData, onExit }, nodeEnvironment)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('withoutOuterTerminal', () => {
  const outer = {
    TMUX: 'a',
    TMUX_PANE: 'b',
    STY: 'c',
    WINDOW: 'd',
    WINDOWID: 'e',
    TERMCAP: 'f',
    COLUMNS: '1',
    LINES: '2'
  }

  it('removes what describes an outer terminal, and nothing else (RTM-27)', () => {
    for (const platform of ['linux', 'darwin'] as const) {
      expect(withoutOuterTerminal({ ...outer, PATH: '/bin' }, platform)).toEqual({ PATH: '/bin' })
    }
  })

  it('keeps everything on Windows', () => {
    expect(withoutOuterTerminal(outer, 'win32')).toEqual(outer)
  })
})

describe('withDefaults', () => {
  const app = { home: '/home/me', env: { PATH: '/bin' } }

  it("uses the home directory and the application's environment when not given (RTM-2)", () => {
    const given = { command: 'pwsh', cols: 80, rows: 24 }
    expect(withDefaults(given, app)).toEqual({
      ...given,
      args: [],
      cwd: '/home/me',
      env: { PATH: '/bin' }
    })
  })

  it('keeps what is given, without adding to the environment (RTM-1)', () => {
    const given = {
      command: 'node',
      args: ['-v'],
      cwd: '/work',
      env: { FOO: 'bar' },
      cols: 80,
      rows: 24
    }
    expect(withDefaults(given, app)).toEqual(given)
  })
})

describe('create', () => {
  it('passes command, arguments, cwd, env and size to the pseudo-terminal (RTM-1)', async () => {
    const given = {
      command: 'node',
      args: ['-e', '1'],
      cwd: '/work',
      env: { FOO: 'bar' },
      cols: 100,
      rows: 40
    }
    await sessions.create(OWNER, { id: 'a', ...given })
    expect(ptys.map((pty) => pty.options)).toEqual([given])
  })

  it("asks for the node's environment when each process starts (RTM-27)", async () => {
    nodeEnvironment.mockImplementation((node) => ({ STOA_NODE: node }))
    expect(nodeEnvironment).not.toHaveBeenCalled()
    await sessions.create(OWNER, options('a', { node: 'n1' }))
    await sessions.create(OWNER, options('b', { node: 'n2' }))
    expect(ptys.map((pty) => pty.options.env)).toEqual([{ STOA_NODE: 'n1' }, { STOA_NODE: 'n2' }])
    expect(ptys[0].options).not.toHaveProperty('node')
  })

  it('rejects a node id that is not a string', async () => {
    const node = 7 as unknown as string
    await expect(sessions.create(OWNER, options('a', { node }))).rejects.toThrow(
      'The node id of a terminal session must be a string.'
    )
    expect(nodeEnvironment).not.toHaveBeenCalled()
    expect(createPty).not.toHaveBeenCalled()
  })

  it("keeps a given environment instead of the node's (RTM-1)", async () => {
    await sessions.create(OWNER, options('a', { node: 'n1', env: { FOO: 'bar' } }))
    expect(ptys[0].options.env).toEqual({ FOO: 'bar' })
    expect(nodeEnvironment).not.toHaveBeenCalled()
  })

  it('raises cols and rows below 1 to 1 (RTM-8)', async () => {
    await sessions.create(OWNER, options('a', { cols: 0, rows: -5 }))
    expect(ptys[0].options).toMatchObject({ cols: 1, rows: 1 })
  })

  it('rejects an id in use and leaves the running session unaffected (RTM-4)', async () => {
    const pty = await start('a')
    await expect(sessions.create(OTHER_OWNER, options('a'))).rejects.toThrow(/"a".*in use/)
    expect(ptys).toHaveLength(1)
    expect(pty.kill).not.toHaveBeenCalled()

    sessions.write('a', 'x')
    expect(pty.write).toHaveBeenCalledWith('x')
    pty.emitData('y')
    expect(onData).toHaveBeenCalledWith(OWNER, { id: 'a', data: 'y' })
  })

  it('rejects when the command cannot be started and leaves no session (RTM-3)', async () => {
    createPty.mockImplementationOnce(() => {
      throw new Error('no such command')
    })
    await expect(sessions.create(OWNER, options('a'))).rejects.toThrow('no such command')

    await expect(start('a')).resolves.toBeInstanceOf(FakePty)
  })
})

describe('write, resize and kill', () => {
  it('reach only the given session (RTM-5, RTM-7, RTM-10)', async () => {
    const a = await start('a')
    const b = await start('b')

    sessions.write('b', 'ls\r')
    sessions.resize('b', 120, 50)
    sessions.kill('b')

    expect(b.write.mock.calls).toEqual([['ls\r']])
    expect(b.resize.mock.calls).toEqual([[120, 50]])
    expect(b.kill).toHaveBeenCalledOnce()
    expect(a.write).not.toHaveBeenCalled()
    expect(a.resize).not.toHaveBeenCalled()
    expect(a.kill).not.toHaveBeenCalled()
  })

  it('raises cols and rows below 1 to 1 on resize (RTM-8)', async () => {
    const pty = await start('a')
    sessions.resize('a', -1, 0)
    expect(pty.resize).toHaveBeenCalledWith(1, 1)
  })

  it('drop data that is not a string and sizes that are not finite', async () => {
    const pty = await start('a')

    // What arrives over IPC is not type-checked.
    sessions.write('a', 5 as unknown as string)
    sessions.write('a', undefined as unknown as string)
    sessions.resize('a', NaN, 24)
    sessions.resize('a', 80, Infinity)
    sessions.resize('a', '80' as unknown as number, 24)

    expect(pty.write).not.toHaveBeenCalled()
    expect(pty.resize).not.toHaveBeenCalled()
  })

  it('do nothing for an unknown id (RTM-9)', async () => {
    const pty = await start('a')

    sessions.write('missing', 'x')
    sessions.resize('missing', 80, 24)
    sessions.kill('missing')

    expect(pty.write).not.toHaveBeenCalled()
    expect(pty.resize).not.toHaveBeenCalled()
    expect(pty.kill).not.toHaveBeenCalled()
  })
})

// A process can have ended while its exit is still to be reported; a real
// pseudo-terminal may throw then.
describe('when the pseudo-terminal throws', () => {
  function breakPty(pty: FakePty): void {
    const fail = (): never => {
      throw new Error('already exited')
    }
    pty.write.mockImplementation(fail)
    pty.resize.mockImplementation(fail)
    pty.kill.mockImplementation(fail)
    pty.forceKill.mockImplementation(fail)
  }

  it.each([
    ['write', () => sessions.write('a', 'x')],
    ['resize', () => sessions.resize('a', 80, 24)],
    ['kill', () => sessions.kill('a')]
  ])('%s has no effect and the session stays until its exit (RTM-9)', async (_name, request) => {
    const pty = await start('a')
    breakPty(pty)

    expect(request).not.toThrow()

    await expect(start('a')).rejects.toThrow(/in use/)
    pty.emitExit({ exitCode: 3 })
    expect(onExit.mock.calls).toEqual([[OWNER, { id: 'a', exitCode: 3 }]])
  })

  it.each([
    ['killOwner', () => sessions.killOwner(OWNER)],
    ['killAll', () => sessions.killAll()]
  ])('%s goes on to the remaining sessions (RTM-12, RTM-13)', async (_name, request) => {
    breakPty(await start('a'))
    const b = await start('b')

    expect(request).not.toThrow()

    expect(b.kill).toHaveBeenCalledOnce()
  })
})

describe('data and exit', () => {
  it('reports output with the owner and session id (RTM-6)', async () => {
    const a = await start('a', OWNER)
    const b = await start('b', OTHER_OWNER)

    a.emitData('one')
    b.emitData('two')

    expect(onData.mock.calls).toEqual([
      [OWNER, { id: 'a', data: 'one' }],
      [OTHER_OWNER, { id: 'b', data: 'two' }]
    ])
  })

  it('reports the exit code with the owner and session id (RTM-11)', async () => {
    const pty = await start('a')
    pty.emitExit({ exitCode: 7, signal: 0 })
    expect(onExit.mock.calls).toEqual([[OWNER, { id: 'a', exitCode: 7, signal: 0 }]])
  })

  it('forgets a session after exit, freeing its id (RTM-9, RTM-11)', async () => {
    const first = await start('a')
    first.emitExit({ exitCode: 0 })

    sessions.write('a', 'x')
    expect(first.write).not.toHaveBeenCalled()

    const second = await start('a')
    sessions.write('a', 'y')
    expect(second.write).toHaveBeenCalledWith('y')
    expect(first.write).not.toHaveBeenCalled()
  })

  it('keeps a killed session until its process has exited (RTM-4, RTM-11)', async () => {
    const pty = await start('a')
    sessions.kill('a')
    await expect(start('a')).rejects.toThrow(/in use/)

    pty.emitExit({ exitCode: 0, signal: 1 })
    expect(onExit).toHaveBeenCalledOnce()
    await expect(start('a')).resolves.toBeInstanceOf(FakePty)
  })
})

describe('killOwner', () => {
  it("kills only that owner's sessions (RTM-12)", async () => {
    const a = await start('a', OWNER)
    const b = await start('b', OTHER_OWNER)
    const c = await start('c', OWNER)

    sessions.killOwner(OWNER)

    expect(a.kill).toHaveBeenCalledOnce()
    expect(c.kill).toHaveBeenCalledOnce()
    expect(b.kill).not.toHaveBeenCalled()
  })
})

describe('killAll', () => {
  it('kills the sessions of every owner (RTM-13)', async () => {
    const a = await start('a', OWNER)
    const b = await start('b', OTHER_OWNER)

    void sessions.killAll()

    expect(a.kill).toHaveBeenCalledOnce()
    expect(b.kill).toHaveBeenCalledOnce()
  })
})

// The fake ignores kill, as a process that ignores being hung up does.
describe('forced ending', () => {
  it.each([
    ['kill', () => sessions.kill('a')],
    ['killOwner', () => sessions.killOwner(OWNER)],
    ['killAll', () => void sessions.killAll()]
  ])('%s forces a process that is left after the grace period', async (_name, request) => {
    const pty = await start('a')
    request()
    expect(pty.kill).toHaveBeenCalledOnce()

    vi.advanceTimersByTime(KILL_GRACE_MS - 1)
    expect(pty.forceKill).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(pty.forceKill).toHaveBeenCalledOnce()
  })

  it('does not force a process that exits within the grace period', async () => {
    const pty = await start('a')
    sessions.kill('a')
    pty.emitExit({ exitCode: 0 })

    const next = await start('a')
    vi.advanceTimersByTime(KILL_GRACE_MS * 2)
    expect(pty.forceKill).not.toHaveBeenCalled()
    expect(next.forceKill).not.toHaveBeenCalled()
  })

  it('does not hang up again or extend the grace period when killed again', async () => {
    const pty = await start('a')
    sessions.kill('a')
    vi.advanceTimersByTime(KILL_GRACE_MS - 1)
    sessions.kill('a')
    vi.advanceTimersByTime(1)
    expect(pty.kill).toHaveBeenCalledOnce()
    expect(pty.forceKill).toHaveBeenCalledOnce()
  })

  it('forces a process that could not be hung up, and survives failing at that', async () => {
    const pty = await start('a')
    const fail = (): never => {
      throw new Error('failed')
    }
    pty.kill.mockImplementation(fail)
    pty.forceKill.mockImplementation(fail)
    sessions.kill('a')
    expect(() => vi.advanceTimersByTime(KILL_GRACE_MS)).not.toThrow()
    expect(pty.forceKill).toHaveBeenCalledOnce()
  })
})

describe('waiting for all sessions to end', () => {
  it('has nothing to wait for without sessions', async () => {
    await expect(sessions.killAll()).resolves.toBe(true)
  })

  it('waits until every process has exited', async () => {
    const a = await start('a')
    const b = await start('b', OTHER_OWNER)
    const done = vi.fn()
    const all = sessions.killAll().then(done)

    a.emitExit({ exitCode: 0 })
    await vi.advanceTimersByTimeAsync(0)
    expect(done).not.toHaveBeenCalled()
    await expect(sessions.create(OWNER, options('b'))).rejects.toThrow(/"b".*in use/)

    b.emitExit({ exitCode: 0 })
    await all
    expect(done).toHaveBeenCalledWith(true)
    // Both ids are free again (RTM-11).
    await expect(sessions.create(OWNER, options('a'))).resolves.toBeUndefined()
    await expect(sessions.create(OWNER, options('b'))).resolves.toBeUndefined()
  })

  it('waits for a forced process to be reported as exited', async () => {
    const pty = await start('a')
    const done = vi.fn()
    const all = sessions.killAll().then(done)
    await vi.advanceTimersByTimeAsync(KILL_GRACE_MS)
    expect(pty.forceKill).toHaveBeenCalledOnce()
    expect(done).not.toHaveBeenCalled()

    pty.emitExit({ exitCode: 0, signal: 9 })
    await all
    expect(done).toHaveBeenCalledWith(true)
    expect(pty.close).not.toHaveBeenCalled()
  })

  it('waits for a session that was being killed already, within its grace period', async () => {
    const pty = await start('a')
    sessions.killOwner(OWNER)
    await vi.advanceTimersByTimeAsync(KILL_GRACE_MS / 2)

    const all = sessions.killAll()
    await vi.advanceTimersByTimeAsync(KILL_GRACE_MS / 2)
    expect(pty.forceKill).toHaveBeenCalledOnce()
    pty.emitExit({ exitCode: 0, signal: 9 })
    await expect(all).resolves.toBe(true)
  })
})

// Such as one of another user, which may not be signalled.
describe('a process that cannot be forced (RTM-15)', () => {
  it('has its pseudo-terminal closed, and may end by that', async () => {
    const pty = await start('a')
    const all = sessions.killAll()
    await vi.advanceTimersByTimeAsync(KILL_GRACE_MS + EXIT_REPORT_MS - 1)
    expect(pty.close).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(pty.close).toHaveBeenCalledOnce()

    pty.emitExit({ exitCode: 0, signal: 1 })
    await expect(all).resolves.toBe(true)
  })

  it('is given up on when it is still there after that', async () => {
    await start('a')
    const ended = await start('b')
    const all = sessions.killAll()
    ended.emitExit({ exitCode: 0 })
    await vi.advanceTimersByTimeAsync(KILL_GRACE_MS + 2 * EXIT_REPORT_MS)
    await expect(all).resolves.toBe(false)
    // It is still there, so its id is still in use.
    await expect(sessions.create(OWNER, options('a'))).rejects.toThrow(/"a".*in use/)
  })

  it('gets no input or resize once its pseudo-terminal is closed', async () => {
    const pty = await start('a')
    sessions.kill('a')
    await vi.advanceTimersByTimeAsync(KILL_GRACE_MS + EXIT_REPORT_MS)
    expect(pty.close).toHaveBeenCalledOnce()

    sessions.write('a', 'x')
    sessions.resize('a', 80, 24)
    expect(pty.write).not.toHaveBeenCalled()
    expect(pty.resize).not.toHaveBeenCalled()
  })

  it('is not waited for again', async () => {
    const pty = await start('a')
    sessions.kill('a')
    await vi.advanceTimersByTimeAsync(KILL_GRACE_MS + 2 * EXIT_REPORT_MS)

    await expect(sessions.killAll()).resolves.toBe(false)
    expect(pty.kill).toHaveBeenCalledOnce()
    pty.emitExit({ exitCode: 0 })
    await expect(sessions.killAll()).resolves.toBe(true)
  })

  it('is given up on also when closing its pseudo-terminal fails', async () => {
    const pty = await start('a')
    pty.close.mockImplementation(() => {
      throw new Error('failed')
    })
    const all = sessions.killAll()
    await vi.advanceTimersByTimeAsync(KILL_GRACE_MS + 2 * EXIT_REPORT_MS)
    await expect(all).resolves.toBe(false)
  })
})
