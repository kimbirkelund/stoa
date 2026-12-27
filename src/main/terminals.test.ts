import { describe, it, expect, beforeEach, vi } from 'vitest'
import type { TerminalSpawnOptions } from '../shared/terminal'
import { TerminalSessions, type PtyExit, type PtyOptions } from './terminals'

// Session rules (RTM-*) against a fake pseudo-terminal; the real one is covered
// by the system tier.
class FakePty {
  write = vi.fn<(data: string) => void>()
  resize = vi.fn<(cols: number, rows: number) => void>()
  kill = vi.fn<() => void>()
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

const OWNER = 1
const OTHER_OWNER = 2

let ptys: FakePty[]
const createPty = vi.fn<(options: PtyOptions) => FakePty>()
const onData = vi.fn()
const onExit = vi.fn()
let sessions: TerminalSessions

function options(id: string, overrides: Partial<TerminalSpawnOptions> = {}): TerminalSpawnOptions {
  return { id, command: 'pwsh', cols: 80, rows: 24, ...overrides }
}

async function start(id: string, ownerId = OWNER): Promise<FakePty> {
  await sessions.create(ownerId, options(id))
  return ptys[ptys.length - 1]
}

beforeEach(() => {
  ptys = []
  vi.resetAllMocks()
  createPty.mockImplementation((ptyOptions) => {
    const pty = new FakePty(ptyOptions)
    ptys.push(pty)
    return pty
  })
  sessions = new TerminalSessions(createPty, { onData, onExit })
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

    sessions.killAll()

    expect(a.kill).toHaveBeenCalledOnce()
    expect(b.kill).toHaveBeenCalledOnce()
  })
})
