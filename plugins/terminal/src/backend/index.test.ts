import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ClientId } from '@stoa/plugin-api/shared'
import { Loopback } from '@stoa/plugin-api/testing'
import type { TerminalSpawnOptions } from '../shared/terminal'
import plugin from './index'
import type { Pty, PtyExit, PtyOptions } from './terminals'

// How the backend connects the sessions to its host. The rules of the sessions are in
// terminals.test.ts; a real pseudo-terminal is used in the system tier.
const { createPty } = vi.hoisted(() => ({ createPty: vi.fn<(options: PtyOptions) => Pty>() }))
vi.mock('./pty', () => ({ createPty }))

const window1 = 'window-1' as ClientId
const window2 = 'window-2' as ClientId

function fakePty() {
  const emit = { data: (_data: string): void => {}, exit: (_exit: PtyExit): void => {} }
  const pty = {
    write: vi.fn(),
    resize: vi.fn(),
    kill: vi.fn(),
    forceKill: vi.fn(),
    close: vi.fn(),
    onData: (listener: (data: string) => void) => void (emit.data = listener),
    onExit: (listener: (exit: PtyExit) => void) => void (emit.exit = listener)
  }
  return { ...pty, emit }
}

const options = (id: string): TerminalSpawnOptions => ({ id, command: 'pwsh', cols: 80, rows: 24 })

let loopback: Loopback
let ptys: ReturnType<typeof fakePty>[]

/** Starts a session from a window. */
async function start(client: ClientId, id: string) {
  await loopback.channelFor(client).invoke('create', options(id))
  return ptys[ptys.length - 1]
}

beforeEach(() => {
  vi.useFakeTimers()
  ptys = []
  createPty.mockReset().mockImplementation(() => {
    const pty = fakePty()
    ptys.push(pty)
    return pty
  })
  loopback = new Loopback(plugin)
})
afterEach(() => {
  vi.useRealTimers()
})

describe('requests', () => {
  it('start, write to, resize and kill a session (RTM-1, RTM-5, RTM-7, RTM-10)', async () => {
    const pty = await start(window1, 'a')
    expect(createPty).toHaveBeenCalledWith({ command: 'pwsh', cols: 80, rows: 24 })
    const channel = loopback.channelFor(window1)
    channel.send('write', 'a', 'ls\r')
    channel.send('resize', 'a', 100, 30)
    expect(pty.write.mock.calls).toEqual([['ls\r']])
    expect(pty.resize.mock.calls).toEqual([[100, 30]])
    expect(pty.kill).not.toHaveBeenCalled()
    await channel.invoke('kill', 'a')
    expect(pty.kill).toHaveBeenCalledOnce()
  })

  it('start a session of a node with the environment of that node (RTM-27)', async () => {
    vi.stubEnv('TMUX', 'outer')
    await loopback.channelFor(window1).invoke('create', { ...options('a'), node: 'n7' })
    const [[{ env }]] = createPty.mock.calls
    expect(env).toMatchObject({ STOA_NODE: 'n7', STOA_WORKSPACE: 'loopback' })
    // Windows keeps what describes an outer terminal.
    expect(env?.TMUX).toBe(process.platform === 'win32' ? 'outer' : undefined)
    vi.unstubAllEnvs()
  })

  it('reject with the reason when a command cannot be started (RTM-3)', async () => {
    createPty.mockImplementation(() => {
      throw new Error('Command not found: pwsh')
    })
    await expect(start(window1, 'a')).rejects.toThrow('Command not found: pwsh')
  })
})

describe('events', () => {
  it('go to the window that created the session, and to no other (RTM-6, RTM-11)', async () => {
    const seen: unknown[][] = []
    for (const client of [window1, window2]) {
      const channel = loopback.channelFor(client)
      channel.on('data', (event) => seen.push([client, 'data', event]))
      channel.on('exit', (event) => seen.push([client, 'exit', event]))
    }
    const first = await start(window1, 'a')
    const second = await start(window2, 'b')
    first.emit.data('one')
    second.emit.data('two')
    first.emit.exit({ exitCode: 3 })
    expect(seen).toEqual([
      [window1, 'data', { id: 'a', data: 'one' }],
      [window2, 'data', { id: 'b', data: 'two' }],
      [window1, 'exit', { id: 'a', exitCode: 3 }]
    ])
  })
})

describe('a window that is gone', () => {
  it('takes its own sessions with it (RTM-12)', async () => {
    const first = await start(window1, 'a')
    const second = await start(window2, 'b')
    loopback.dropClient(window1)
    expect(first.kill).toHaveBeenCalledOnce()
    expect(second.kill).not.toHaveBeenCalled()
  })
})

describe('shutdown', () => {
  it('resolves once every process has ended (RTM-13)', async () => {
    const first = await start(window1, 'a')
    const second = await start(window2, 'b')
    const settled = vi.fn()
    const done = loopback.shutdown().then(settled)
    first.emit.exit({ exitCode: 0 })
    await vi.advanceTimersByTimeAsync(0)
    expect(settled).not.toHaveBeenCalled()
    second.emit.exit({ exitCode: 0 })
    await done
  })

  it('resolves at once without sessions', async () => {
    await expect(loopback.shutdown()).resolves.toBeUndefined()
  })

  it('rejects when a process survives (RTM-15)', async () => {
    await start(window1, 'a')
    const rejected = expect(loopback.shutdown()).rejects.toThrow(
      'A terminal process could not be ended.'
    )
    await vi.runAllTimersAsync()
    await rejected
  })
})
