import { describe, expect, it, vi } from 'vitest'
import { fakeTerminalApi } from './fakeTerminalApi'
import { TerminalSession } from './session'

// Unit tier: the life of a session without a view. What needs a view is in TerminalSection.stories.tsx.
const pwsh = { command: 'pwsh', args: ['-NoLogo'] }

/** A start that the test completes. */
function heldStart() {
  let succeed = (): void => {}
  let fail = (_error: Error): void => {}
  const start = (): Promise<void> =>
    new Promise((resolve, reject) => {
      succeed = resolve
      fail = reject
    })
  return { start, succeed: () => succeed(), fail: (error: Error) => fail(error) }
}

const settled = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

describe('TerminalSession', () => {
  it('starts its command under an id of its own (RTM-16)', () => {
    const api = fakeTerminalApi()
    const first = new TerminalSession(api, 'n1', pwsh)
    new TerminalSession(api, 'n1', pwsh)
    expect(api.created[0]).toMatchObject(pwsh)
    expect(api.created[0].id).not.toBe(api.created[1].id)
    expect(first.commandLine).toBe('pwsh -NoLogo')
  })

  it('starts its process for its node (RTM-27)', () => {
    const api = fakeTerminalApi()
    new TerminalSession(api, 'n1', pwsh)
    expect(api.created[0].node).toBe('n1')
    expect(api.created[0].id).not.toBe('n1')
  })

  it('answers a cursor position request without a view', async () => {
    const api = fakeTerminalApi()
    new TerminalSession(api, 'n1', pwsh)
    api.pushData('ab\x1b[6n')
    await vi.waitFor(() => expect(api.input()).toBe('\x1b[1;3R'))
  })

  it('ignores the output and exit of other sessions', async () => {
    const api = fakeTerminalApi()
    const first = new TerminalSession(api, 'n1', pwsh)
    new TerminalSession(api, 'n1', pwsh)
    api.pushExit(3)
    api.pushData('\x1b[6n')
    await settled()
    expect(first.status).toEqual({ kind: 'running' })
    expect(api.input(api.created[0].id)).toBe('')
  })

  it('reports the exit code, and does not kill what has exited (RTM-24)', async () => {
    const api = fakeTerminalApi()
    const session = new TerminalSession(api, 'n1', pwsh)
    const listener = vi.fn()
    session.onStatus(listener)
    api.pushExit(3)
    expect(session.status).toEqual({ kind: 'exited', code: 3 })
    expect(listener).toHaveBeenCalledTimes(1)
    session.dispose()
    await settled()
    expect(api.killed).toEqual([])
  })

  it('reports why it could not start (RTM-25)', async () => {
    const api = fakeTerminalApi(() => Promise.reject(new Error('no such command')))
    const session = new TerminalSession(api, 'n1', pwsh)
    await vi.waitFor(() =>
      expect(session.status).toEqual({ kind: 'failed', message: 'no such command' })
    )
  })

  it('kills its process once when disposed, also more than once (RTM-22)', async () => {
    const api = fakeTerminalApi()
    const session = new TerminalSession(api, 'n1', pwsh)
    session.dispose()
    session.dispose()
    session.detach()
    session.fit()
    await settled()
    expect(api.killed).toEqual([api.created[0].id])
  })

  it('kills a process whose start completes after dispose', async () => {
    const held = heldStart()
    const api = fakeTerminalApi(held.start)
    new TerminalSession(api, 'n1', pwsh).dispose()
    await settled()
    expect(api.killed).toEqual([])
    held.succeed()
    await settled()
    expect(api.killed).toEqual([api.created[0].id])
  })

  // An unhandled rejection fails the test run.
  it('takes a start that fails after dispose', async () => {
    const held = heldStart()
    const api = fakeTerminalApi(held.start)
    new TerminalSession(api, 'n1', pwsh).dispose()
    held.fail(new Error('no such command'))
    await settled()
    expect(api.killed).toEqual([])
  })
})
