import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import type { BackendContribution, BackendHost, BackendPlugin } from '../backend'
import type { ClientId } from '../shared'
import { Loopback } from './loopback'

const a = 'a' as ClientId
const b = 'b' as ClientId

/** A loopback around a plugin that only runs `activate`, and the host the plugin was given. */
function connect(activate: (host: BackendHost) => BackendContribution | void = () => {}) {
  let host!: BackendHost
  const loopback = new Loopback({
    id: 'test',
    activate(given) {
      host = given
      return activate(given) ?? {}
    }
  })
  return { loopback, host }
}

let logged: MockInstance<typeof console.error>
beforeEach(() => {
  logged = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

describe('invoke', () => {
  it('calls the handler with the client and the arguments, and resolves to its result', async () => {
    const { loopback } = connect((host) => {
      host.handle('describe', (client, ...args) => Promise.resolve([client, ...args]))
    })
    await expect(loopback.channelFor(a).invoke('describe', 1, 'x')).resolves.toEqual(['a', 1, 'x'])
    await expect(loopback.channelFor(b).invoke('describe')).resolves.toEqual(['b'])
  })

  it.each([
    [
      'throws',
      () => {
        throw new TypeError('no such file')
      }
    ],
    ['rejects', () => Promise.reject(new TypeError('no such file'))]
  ])('rejects with the message when the handler %s', async (_how, handler) => {
    const { loopback } = connect((host) => host.handle('open', handler))
    const failure: unknown = await loopback
      .channelFor(a)
      .invoke('open')
      .catch((e: unknown) => e)
    expect(failure).toEqual(new Error('no such file'))
    expect(failure).not.toBeInstanceOf(TypeError)
  })

  it('rejects a name without a handler, also when a listener has it', async () => {
    const listener = vi.fn()
    const { loopback } = connect((host) => host.on('write', listener))
    await expect(loopback.channelFor(a).invoke('write')).rejects.toThrow('"write"')
    expect(listener).not.toHaveBeenCalled()
  })

  it('copies arguments and results', async () => {
    const kept: unknown[] = []
    const { loopback } = connect((host) => {
      host.handle('keep', (_client, value) => {
        kept.push(value)
        return value
      })
    })
    const value = { items: [1] }
    const result = await loopback.channelFor(a).invoke('keep', value)
    expect(kept[0]).toEqual(value)
    expect(kept[0]).not.toBe(value)
    expect(result).toEqual(value)
    expect(result).not.toBe(kept[0])
  })

  it('rejects arguments and results that cannot be copied', async () => {
    const handler = vi.fn(() => () => {})
    const { loopback } = connect((host) => host.handle('fn', handler))
    const channel = loopback.channelFor(a)
    await expect(channel.invoke('fn', () => {})).rejects.toThrow()
    expect(handler).not.toHaveBeenCalled()
    await expect(channel.invoke('fn')).rejects.toThrow()
  })
})

describe('send', () => {
  it('calls the listener with the client and the arguments', () => {
    const listener = vi.fn()
    const { loopback } = connect((host) => host.on('write', listener))
    loopback.channelFor(a).send('write', 'text', 2)
    expect(listener.mock.calls).toEqual([['a', 'text', 2]])
  })

  it('throws for arguments that cannot be copied', () => {
    const listener = vi.fn()
    const { loopback } = connect((host) => host.on('write', listener))
    expect(() => loopback.channelFor(a).send('write', () => {})).toThrow()
    expect(listener).not.toHaveBeenCalled()
  })

  it('logs a name without a listener and calls no handler', () => {
    const handler = vi.fn()
    const { loopback } = connect((host) => host.handle('create', handler))
    loopback.channelFor(a).send('create')
    expect(handler).not.toHaveBeenCalled()
    expect(logged).toHaveBeenCalledOnce()
  })

  it('logs a failing listener instead of telling the sender', () => {
    const failure = new Error('broken')
    const { loopback } = connect((host) =>
      host.on('write', () => {
        throw failure
      })
    )
    loopback.channelFor(a).send('write')
    expect(logged).toHaveBeenCalledWith(expect.any(String), failure)
  })

  it('logs a listener whose promise rejects (RPL-25)', async () => {
    const failure = new Error('broken')
    const { loopback } = connect((host) => host.on('write', () => Promise.reject(failure)))
    loopback.channelFor(a).send('write')
    await vi.waitFor(() => expect(logged).toHaveBeenCalledWith(expect.any(String), failure))
  })
})

describe('order', () => {
  it('keeps the order of messages from a client, across send and invoke', async () => {
    const seen: unknown[] = []
    const { loopback } = connect((host) => {
      host.on('write', (_client, value) => {
        seen.push(value)
      })
      host.handle('flush', (_client, value) => {
        seen.push(value)
      })
    })
    const channel = loopback.channelFor(a)
    channel.send('write', 1)
    const flushed = channel.invoke('flush', 2)
    channel.send('write', 3)
    await flushed
    expect(seen).toEqual([1, 2, 3])
  })

  it('keeps the order of events for every listener, also when one causes another event', () => {
    const { loopback, host } = connect((host) =>
      host.on('more', (client) => host.emit(client, 'data', 2))
    )
    const channel = loopback.channelFor(a)
    const second = vi.fn()
    channel.on('data', (value) => {
      if (value === 1) channel.send('more')
    })
    channel.on('data', second)
    host.emit(a, 'data', 1)
    expect(second.mock.calls).toEqual([[1], [2]])
  })
})

describe('order in the backend', () => {
  it('finishes a callback before the next, also when its event causes a message or call', async () => {
    const seen: string[] = []
    const { loopback } = connect((host) => {
      host.on('start', (client) => {
        seen.push('start begins')
        host.emit(client, 'started')
        seen.push('start ends')
      })
      host.on('next', () => {
        seen.push('next')
      })
      host.handle('ask', () => {
        seen.push('ask')
        return 'answer'
      })
    })
    const channel = loopback.channelFor(a)
    let answer: Promise<unknown> | undefined
    channel.on('started', () => {
      channel.send('next')
      answer = channel.invoke('ask')
    })
    channel.send('start')
    expect(seen).toEqual(['start begins', 'start ends', 'next', 'ask'])
    await expect(answer).resolves.toBe('answer')
  })

  it('tells the plugin about a dropped client after the messages it had sent', () => {
    const seen: string[] = []
    const { loopback } = connect((host) => {
      host.on('start', (client) => host.emit(client, 'started'))
      host.on('last', () => {
        seen.push('last')
      })
      host.onClientGone(() => {
        seen.push('gone')
      })
    })
    const channel = loopback.channelFor(a)
    channel.on('started', () => {
      channel.send('last')
      loopback.dropClient(a)
    })
    channel.send('start')
    expect(seen).toEqual(['last', 'gone'])
  })
})

describe('activating', () => {
  it.each([
    ['nothing', undefined],
    ['a promise', Promise.resolve({})],
    ['a shutdown that is not a function', { shutdown: true }]
  ])('refuses a plugin whose activate returns %s (RPL-28)', (_what, contribution) => {
    const bad: BackendPlugin = { id: 'bad', activate: () => contribution as BackendContribution }
    expect(() => new Loopback(bad)).toThrow('"bad"')
  })
})

describe('registering', () => {
  it('refuses a second handler or listener for a name, but lets one of each share it', () => {
    const { host } = connect((host) => {
      host.handle('x', () => {})
      host.on('x', () => {})
    })
    expect(() => host.handle('x', () => {})).toThrow('"x"')
    expect(() => host.on('x', () => {})).toThrow('"x"')
  })
})

describe('emit', () => {
  it('reaches every listener for the name in the addressed client only', () => {
    const { loopback, host } = connect()
    const [first, second, otherName, otherClient] = [vi.fn(), vi.fn(), vi.fn(), vi.fn()]
    loopback.channelFor(a).on('data', first)
    loopback.channelFor(a).on('data', second)
    loopback.channelFor(a).on('exit', otherName)
    loopback.channelFor(b).on('data', otherClient)
    host.emit(a, 'data', 'text', 2)
    expect(first.mock.calls).toEqual([['text', 2]])
    expect(second.mock.calls).toEqual([['text', 2]])
    expect(otherName).not.toHaveBeenCalled()
    expect(otherClient).not.toHaveBeenCalled()
  })

  it('no longer reaches an unsubscribed listener, and keeps other subscriptions of it', () => {
    const { loopback, host } = connect()
    const listener = vi.fn()
    const channel = loopback.channelFor(a)
    const stop = channel.on('data', listener)
    channel.on('data', listener)
    stop()
    stop()
    host.emit(a, 'data')
    expect(listener).toHaveBeenCalledOnce()
  })

  it('does not reach a listener unsubscribed by an earlier one during the same event', () => {
    const { loopback, host } = connect()
    const channel = loopback.channelFor(a)
    const second = vi.fn()
    channel.on('data', () => stopSecond())
    const stopSecond = channel.on('data', second)
    host.emit(a, 'data')
    expect(second).not.toHaveBeenCalled()
  })

  it('logs a failing listener and still reaches the others', () => {
    const { loopback, host } = connect()
    const second = vi.fn()
    loopback.channelFor(a).on('data', () => {
      throw new Error('broken')
    })
    loopback.channelFor(a).on('data', second)
    host.emit(a, 'data')
    expect(second).toHaveBeenCalledOnce()
    expect(logged).toHaveBeenCalledOnce()
  })

  it('throws for arguments that cannot be copied', () => {
    const { loopback, host } = connect()
    const listener = vi.fn()
    loopback.channelFor(a).on('data', listener)
    expect(() => host.emit(a, 'data', () => {})).toThrow()
    expect(listener).not.toHaveBeenCalled()
  })

  it('copies the arguments', () => {
    const { loopback, host } = connect()
    const listener = vi.fn()
    loopback.channelFor(a).on('data', listener)
    const value = { items: [1] }
    host.emit(a, 'data', value)
    expect(listener).toHaveBeenCalledWith(value)
    expect(listener.mock.calls[0][0]).not.toBe(value)
  })
})

describe('dropClient', () => {
  it('tells the plugin once, also about a client that never got a channel', () => {
    const gone = vi.fn()
    const { loopback } = connect((host) => host.onClientGone(gone))
    loopback.dropClient(a)
    loopback.dropClient(a)
    expect(gone.mock.calls).toEqual([['a']])
  })

  it('tells every callback even when one fails', () => {
    const second = vi.fn()
    const { loopback } = connect((host) => {
      host.onClientGone(() => {
        throw new Error('broken')
      })
      host.onClientGone(second)
    })
    loopback.dropClient(a)
    expect(second).toHaveBeenCalledOnce()
    expect(logged).toHaveBeenCalledOnce()
  })

  it('logs a callback whose promise rejects (RPL-25)', async () => {
    const failure = new Error('broken')
    const second = vi.fn()
    const { loopback } = connect((host) => {
      host.onClientGone(() => Promise.reject(failure))
      host.onClientGone(second)
    })
    loopback.dropClient(a)
    expect(second).toHaveBeenCalledOnce()
    await vi.waitFor(() => expect(logged).toHaveBeenCalledWith(expect.any(String), failure))
  })

  it('makes emitting to the client do nothing, from the callback on', () => {
    const { loopback, host } = connect((host) => host.onClientGone((c) => host.emit(c, 'data')))
    const [dropped, other] = [vi.fn(), vi.fn()]
    loopback.channelFor(a).on('data', dropped)
    loopback.channelFor(b).on('data', other)
    loopback.dropClient(a)
    host.emit(a, 'data')
    host.emit(b, 'data')
    expect(dropped).not.toHaveBeenCalled()
    expect(other).toHaveBeenCalledOnce()
  })

  it('stops an event under way, and those waiting', () => {
    const { loopback, host } = connect()
    const channel = loopback.channelFor(a)
    const second = vi.fn()
    channel.on('data', () => {
      host.emit(a, 'data')
      loopback.dropClient(a)
    })
    channel.on('data', second)
    host.emit(a, 'data')
    expect(second).not.toHaveBeenCalled()
  })

  it('refuses further use of the client', async () => {
    const handler = vi.fn()
    const { loopback } = connect((host) => {
      host.handle('x', handler)
      host.on('x', handler)
    })
    const channel = loopback.channelFor(a)
    loopback.dropClient(a)
    await expect(channel.invoke('x')).rejects.toThrow(/gone/)
    expect(() => channel.send('x')).toThrow(/gone/)
    expect(() => channel.on('x', handler)).toThrow(/gone/)
    expect(() => loopback.channelFor(a)).toThrow(/gone/)
    expect(handler).not.toHaveBeenCalled()
  })
})

describe('processEnvironment', () => {
  it('has the node id and a made-up workspace, over the environment of the test', () => {
    const { host } = connect()
    vi.stubEnv('STOA_WORKSPACE', 'outer')
    vi.stubEnv('STOA_TEST_INHERITED', 'yes')
    try {
      expect(host.processEnvironment('section-1')).toMatchObject({
        STOA_TEST_INHERITED: 'yes',
        STOA_WORKSPACE: 'loopback',
        STOA_NODE: 'section-1'
      })
    } finally {
      vi.unstubAllEnvs()
    }
  })
})

describe('shutdown', () => {
  it('resolves for a plugin that has none', async () => {
    await expect(connect().loopback.shutdown()).resolves.toBeUndefined()
  })

  it('waits for the plugin, and calls it only once', async () => {
    let finish!: () => void
    const shutdown = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)))
    const { loopback } = connect(() => ({ shutdown }))
    const settled = vi.fn()
    const done = loopback.shutdown().then(settled)
    void loopback.shutdown()
    await Promise.resolve()
    expect(settled).not.toHaveBeenCalled()
    finish()
    await done
    expect(shutdown).toHaveBeenCalledOnce()
  })

  it('drops the clients still present first', async () => {
    const seen: string[] = []
    const { loopback } = connect((host) => {
      host.onClientGone((client) => {
        seen.push(client)
      })
      return {
        shutdown: () => {
          seen.push('shutdown')
          return Promise.resolve()
        }
      }
    })
    loopback.channelFor(a)
    loopback.channelFor(b)
    loopback.dropClient(a)
    await loopback.shutdown()
    expect(seen).toEqual(['a', 'b', 'shutdown'])
    expect(() => loopback.channelFor(b)).toThrow(/gone/)
  })

  it('rejects with what the plugin rejects with', async () => {
    const failure = new Error('still running')
    const { loopback } = connect(() => ({ shutdown: () => Promise.reject(failure) }))
    await expect(loopback.shutdown()).rejects.toBe(failure)
  })
})
