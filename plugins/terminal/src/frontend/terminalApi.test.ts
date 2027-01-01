import { describe, expect, it, vi } from 'vitest'
import type { BackendHost } from '@stoa/plugin-api/backend'
import type { ClientId } from '@stoa/plugin-api/shared'
import { Loopback } from '@stoa/plugin-api/testing'
import { terminalApi } from './terminalApi'

const window1 = 'window-1' as ClientId
const window2 = 'window-2' as ClientId

/** The API in a window, over a backend that only records what reaches it. */
function connect(create: () => unknown = () => {}) {
  const calls: unknown[][] = []
  let host!: BackendHost
  const loopback = new Loopback({
    id: 'terminal',
    activate: (given) => {
      host = given
      host.handle('create', (...args) => {
        calls.push(['create', ...args])
        return create()
      })
      host.handle('kill', (...args) => void calls.push(['kill', ...args]))
      host.on('write', (...args) => void calls.push(['write', ...args]))
      host.on('resize', (...args) => void calls.push(['resize', ...args]))
      return {}
    }
  })
  return { api: terminalApi(loopback.channelFor(window1)), calls, host }
}

describe('terminalApi', () => {
  it('passes every request to the backend, in order', async () => {
    const { api, calls } = connect()
    const options = { id: 'a', command: 'pwsh', args: ['-NoLogo'], cols: 80, rows: 24 }
    await expect(api.create(options)).resolves.toBeUndefined()
    api.write('a', 'ls\r')
    api.resize('a', 100, 30)
    await expect(api.kill('a')).resolves.toBeUndefined()
    expect(calls).toEqual([
      ['create', window1, options],
      ['write', window1, 'a', 'ls\r'],
      ['resize', window1, 'a', 100, 30],
      ['kill', window1, 'a']
    ])
  })

  it('rejects with the message of a failed start (RTM-3)', async () => {
    const { api } = connect(() => Promise.reject(new Error('Command not found: nope')))
    await expect(api.create({ id: 'a', command: 'nope', cols: 80, rows: 24 })).rejects.toThrow(
      /^Command not found: nope$/
    )
  })

  it.each([
    ['onData', 'data', { id: 'a', data: 'text' }],
    ['onExit', 'exit', { id: 'a', exitCode: 3, signal: 1 }]
  ] as const)('%s passes on the events of its own window until unsubscribed', (on, name, event) => {
    const { api, host } = connect()
    const listener = vi.fn()
    const stop = api[on](listener)
    host.emit(window1, name, event)
    host.emit(window2, name, event)
    expect(listener.mock.calls).toEqual([[event]])
    stop()
    host.emit(window1, name, event)
    expect(listener).toHaveBeenCalledOnce()
  })
})
