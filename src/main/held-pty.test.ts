import { describe, it, expect, beforeEach, vi } from 'vitest'
import { holdUntilOutput } from './held-pty'
import type { Pty, PtyExit } from './terminals'

// What createPty puts around node-pty on Windows, against a fake of it.
const log: string[] = []
const terminate = vi.fn()
const raw = {
  write: vi.fn<(data: string) => void>(),
  resize: vi.fn<(cols: number, rows: number) => void>(),
  kill: vi.fn<() => void>(),
  onData: (listener: (data: string) => void) => void dataListeners.push(listener),
  onExit: (listener: (exit: PtyExit) => void) => void exitListeners.push(listener)
}
let dataListeners: ((data: string) => void)[]
let exitListeners: ((exit: PtyExit) => void)[]
let pty: Pty

function output(): void {
  dataListeners.forEach((listener) => listener('x'))
}

function nextTurn(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve))
}

beforeEach(() => {
  vi.resetAllMocks()
  log.length = 0
  dataListeners = []
  exitListeners = []
  raw.write.mockImplementation((data) => void log.push(`write ${data}`))
  raw.resize.mockImplementation((cols, rows) => void log.push(`resize ${cols}x${rows}`))
  raw.kill.mockImplementation(() => void log.push('kill'))
  pty = holdUntilOutput(raw, terminate)
})

describe('holdUntilOutput', () => {
  it('holds requests until just after the first output, then runs them in order', async () => {
    pty.write('a')
    pty.resize(80, 24)
    await nextTurn()
    expect(log).toEqual([])

    output()
    pty.write('b')
    pty.kill()
    expect(log).toEqual([])

    await nextTurn()
    expect(log).toEqual(['write a', 'resize 80x24', 'write b', 'kill'])
  })

  it('passes requests straight on after that, and runs held ones only once', async () => {
    pty.write('a')
    output()
    await nextTurn()

    pty.write('b')
    expect(log).toEqual(['write a', 'write b'])
    output()
    await nextTurn()
    expect(log).toEqual(['write a', 'write b'])
  })

  it('goes on to the next held request when one throws', async () => {
    raw.resize.mockImplementation(() => {
      throw new Error('already exited')
    })
    pty.resize(80, 24)
    pty.write('a')
    output()
    await nextTurn()
    expect(log).toEqual(['write a'])
  })

  it('drops held requests when the process exits', async () => {
    pty.kill()
    output()
    exitListeners.forEach((listener) => listener({ exitCode: 0 }))
    await nextTurn()
    expect(log).toEqual([])
  })

  it('forceKill terminates a process that has given no output', () => {
    pty.kill()
    expect(terminate).not.toHaveBeenCalled()
    pty.forceKill()
    expect(terminate).toHaveBeenCalledOnce()
  })

  it('forceKill terminates a process that is left after kill has been passed on', async () => {
    output()
    await nextTurn()
    pty.kill()
    expect(log).toEqual(['kill'])
    pty.forceKill()
    expect(terminate).toHaveBeenCalledOnce()
  })

  it('forceKill does nothing once the exit has been reported', () => {
    exitListeners.forEach((listener) => listener({ exitCode: 0 }))
    pty.forceKill()
    expect(terminate).not.toHaveBeenCalled()
  })

  it('reports output and exit', () => {
    const onData = vi.fn()
    const onExit = vi.fn()
    pty.onData(onData)
    pty.onExit(onExit)
    output()
    exitListeners.forEach((listener) => listener({ exitCode: 7 }))
    expect(onData).toHaveBeenCalledWith('x')
    expect(onExit).toHaveBeenCalledWith({ exitCode: 7 })
  })
})
