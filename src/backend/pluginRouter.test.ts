import { delimiter } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import type { BackendContribution, BackendHost, BackendPlugin } from '@stoa/plugin-api/backend'
import type { ClientId } from '@stoa/plugin-api/shared'
import { PluginRouter, type NodeProcesses, type SendEvent } from './pluginRouter'

const a = 'a' as ClientId
const b = 'b' as ClientId

/** A plugin that only runs `activate`. */
function plugin(
  id: string,
  activate: (host: BackendHost) => BackendContribution | void = () => {}
): BackendPlugin {
  return { id, activate: (host) => activate(host) ?? {} }
}

function route(...plugins: BackendPlugin[]) {
  const sendEvent = vi.fn<SendEvent>()
  const processes = {
    heldWorkspace: vi.fn<NodeProcesses['heldWorkspace']>(),
    launcherDirectory: '/stoa/bin'
  }
  const router = new PluginRouter(sendEvent, processes)
  for (const plugin of plugins) router.activate(plugin)
  return { router, sendEvent, processes }
}

let logged: MockInstance<typeof console.error>
beforeEach(() => {
  logged = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

describe('activate', () => {
  it('refuses an id already in use, naming it (RPL-23)', () => {
    const first = vi.fn()
    const second = vi.fn()
    const { router } = route(plugin('one', first))
    expect(() => router.activate(plugin('one', second))).toThrow('"one"')
    expect(() => route(plugin('two'), plugin('two'))).toThrow('"two"')
    expect(first).toHaveBeenCalledOnce()
    expect(second).not.toHaveBeenCalled()
  })

  it('does not route to a plugin whose activation failed', async () => {
    const handler = vi.fn()
    const { router } = route()
    const failing = plugin('one', (host) => {
      host.handle('x', handler)
      throw new Error('broken')
    })
    expect(() => router.activate(failing)).toThrow('broken')
    await expect(router.invoke(a, 'one', 'x', [])).rejects.toThrow('"one"')
    expect(handler).not.toHaveBeenCalled()
  })

  it('keeps the other plugins working when one cannot be activated (RPL-44)', async () => {
    const answering = (id: string) => plugin(id, (host) => host.handle('x', () => id))
    const { router } = route(answering('before'))
    const failing = plugin('failing', () => {
      throw new Error('broken')
    })
    expect(() => router.activate(failing)).toThrow('broken')
    router.activate(answering('after'))
    await expect(router.invoke(a, 'before', 'x', [])).resolves.toBe('before')
    await expect(router.invoke(a, 'after', 'x', [])).resolves.toBe('after')
  })

  it('refuses a second handler or listener for a name, but lets one of each share it (RPL-24)', () => {
    route(
      plugin('one', (host) => {
        host.handle('x', () => {})
        host.on('x', () => {})
        expect(() => host.handle('x', () => {})).toThrow('"x"')
        expect(() => host.on('x', () => {})).toThrow('"x"')
      })
    )
    expect.assertions(2)
  })

  it.each([
    ['nothing', undefined],
    ['a promise', Promise.resolve({})],
    ['a shutdown that is not a function', { shutdown: true }]
  ])('refuses a plugin whose activate returns %s (RPL-28)', (_what, contribution) => {
    const bad: BackendPlugin = { id: 'bad', activate: () => contribution as BackendContribution }
    expect(() => route(bad)).toThrow('"bad"')
  })
})

describe('invoke', () => {
  it('calls the handler of the addressed plugin and resolves to its result (RPL-14)', async () => {
    const other = vi.fn()
    const { router } = route(
      plugin('one', (host) =>
        host.handle('create', (client, ...args) => Promise.resolve([client, ...args]))
      ),
      plugin('two', (host) => host.handle('create', other))
    )
    await expect(router.invoke(a, 'one', 'create', [1, 'x'])).resolves.toEqual(['a', 1, 'x'])
    expect(other).not.toHaveBeenCalled()
  })

  it('rejects when the handler throws or rejects (RPL-14)', async () => {
    const { router } = route(
      plugin('one', (host) => {
        host.handle('throws', () => {
          throw new Error('thrown')
        })
        host.handle('rejects', () => Promise.reject(new Error('rejected')))
      })
    )
    await expect(router.invoke(a, 'one', 'throws', [])).rejects.toThrow('thrown')
    await expect(router.invoke(a, 'one', 'rejects', [])).rejects.toThrow('rejected')
  })

  it('rejects an unknown plugin id (RPL-12)', async () => {
    const { router } = route(plugin('one'))
    await expect(router.invoke(a, 'nope', 'x', [])).rejects.toThrow('"nope"')
  })

  it('rejects a name without a handler, also when a listener has it (RPL-13)', async () => {
    const listener = vi.fn()
    const { router } = route(plugin('one', (host) => host.on('x', listener)))
    await expect(router.invoke(a, 'one', 'x', [])).rejects.toThrow('"x"')
    expect(listener).not.toHaveBeenCalled()
  })
})

describe('send', () => {
  it('calls the listener of the addressed plugin, in the order sent (RPL-15)', () => {
    const listener = vi.fn()
    const other = vi.fn()
    const { router } = route(
      plugin('one', (host) => host.on('write', listener)),
      plugin('two', (host) => host.on('write', other))
    )
    router.send(a, 'one', 'write', ['first', 1])
    router.send(b, 'one', 'write', ['second'])
    expect(listener.mock.calls).toEqual([
      ['a', 'first', 1],
      ['b', 'second']
    ])
    expect(other).not.toHaveBeenCalled()
  })

  it('drops and logs an unknown plugin id or name (RPL-12, RPL-13)', () => {
    const handler = vi.fn()
    const { router } = route(plugin('one', (host) => host.handle('x', handler)))
    router.send(a, 'nope', 'x', [])
    expect(logged).toHaveBeenLastCalledWith(expect.stringContaining('"nope"'))
    router.send(a, 'one', 'x', [])
    expect(logged).toHaveBeenLastCalledWith(expect.stringContaining('"x"'))
    expect(handler).not.toHaveBeenCalled()
  })

  it('logs a throwing listener instead of propagating it (RPL-25)', () => {
    const failure = new Error('broken')
    const { router } = route(
      plugin('one', (host) =>
        host.on('x', () => {
          throw failure
        })
      )
    )
    router.send(a, 'one', 'x', [])
    expect(logged).toHaveBeenCalledWith(expect.stringContaining('"one"'), failure)
  })

  it('logs a listener whose promise rejects (RPL-25)', async () => {
    const failure = new Error('broken')
    const { router } = route(plugin('one', (host) => host.on('x', () => Promise.reject(failure))))
    router.send(a, 'one', 'x', [])
    await vi.waitFor(() => expect(logged).toHaveBeenCalledWith(expect.any(String), failure))
  })
})

describe('emit', () => {
  it('sends events under the id of the emitting plugin, in the order emitted (RPL-16)', () => {
    const { sendEvent } = route(
      plugin('one', (host) => {
        host.emit(a, 'data', 'text', 2)
        host.emit(b, 'exit')
      })
    )
    expect(sendEvent.mock.calls).toEqual([
      ['a', 'one', 'data', ['text', 2]],
      ['b', 'one', 'exit', []]
    ])
  })

  it('throws to the plugin when the event cannot be sent (RPL-26)', () => {
    let host!: BackendHost
    const { sendEvent } = route(plugin('one', (given) => void (host = given)))
    sendEvent.mockImplementation(() => {
      throw new Error('could not be cloned')
    })
    expect(() => host.emit(a, 'data')).toThrow('could not be cloned')
  })

  it('does nothing for a client that is gone, from its notification on (RPL-22)', () => {
    let host!: BackendHost
    const { router, sendEvent } = route(
      plugin('one', (given) => {
        host = given
        host.onClientGone((client) => host.emit(client, 'data'))
      })
    )
    router.clientGone(a)
    host.emit(a, 'data')
    expect(sendEvent).not.toHaveBeenCalled()
    host.emit(b, 'data')
    expect(sendEvent).toHaveBeenCalledOnce()
  })
})

describe('processEnvironment', () => {
  it('has the node, and the workspace held at the time of the call (RPL-58, RPL-59)', () => {
    let host!: BackendHost
    const { processes } = route(plugin('one', (given) => void (host = given)))
    expect(host.processEnvironment('n1')).not.toHaveProperty('STOA_WORKSPACE')
    processes.heldWorkspace.mockReturnValue('Work')
    expect(host.processEnvironment('n1')).toMatchObject({
      STOA_WORKSPACE: 'Work',
      STOA_NODE: 'n1'
    })
  })

  it("is made from the backend's own environment and the launcher directory (RPL-58, RPL-60)", () => {
    vi.stubEnv('STOA_TEST_INHERITED', 'yes')
    vi.stubEnv('PATH', 'inherited')
    try {
      let host!: BackendHost
      route(plugin('one', (given) => void (host = given)))
      const environment = host.processEnvironment('n1')
      expect(environment.STOA_TEST_INHERITED).toBe('yes')
      const path = Object.entries(environment).find(([name]) => name.toUpperCase() === 'PATH')
      expect(path?.[1]).toBe(`/stoa/bin${delimiter}inherited`)
    } finally {
      vi.unstubAllEnvs()
    }
  })
})

describe('clientGone', () => {
  it('tells every callback of every plugin once, even when one fails (RPL-18)', () => {
    const second = vi.fn()
    const other = vi.fn()
    const { router } = route(
      plugin('one', (host) => {
        host.onClientGone(() => {
          throw new Error('broken')
        })
        host.onClientGone(second)
      }),
      plugin('two', (host) => host.onClientGone(other))
    )
    router.clientGone(a)
    router.clientGone(a)
    expect(second.mock.calls).toEqual([['a']])
    expect(other.mock.calls).toEqual([['a']])
    expect(logged).toHaveBeenCalledOnce()
  })

  it('logs a callback whose promise rejects (RPL-25)', async () => {
    const failure = new Error('broken')
    const second = vi.fn()
    const { router } = route(
      plugin('one', (host) => host.onClientGone(() => Promise.reject(failure))),
      plugin('two', (host) => host.onClientGone(second))
    )
    router.clientGone(a)
    expect(second).toHaveBeenCalledOnce()
    await vi.waitFor(() => expect(logged).toHaveBeenCalledWith(expect.any(String), failure))
  })
})

describe('isShutDown', () => {
  it('is true from the start when no plugin has a shutdown', () => {
    expect(route(plugin('one')).router.isShutDown).toBe(true)
  })

  it('is true once shutdown has settled', async () => {
    const { router } = route(plugin('one', () => ({ shutdown: () => Promise.resolve() })))
    expect(router.isShutDown).toBe(false)
    const done = router.shutdown()
    expect(router.isShutDown).toBe(false)
    await done
    expect(router.isShutDown).toBe(true)
  })
})

describe('shutdown', () => {
  it('resolves when no plugin has one', async () => {
    await expect(route(plugin('one')).router.shutdown()).resolves.toBeUndefined()
  })

  it('waits for every plugin, and calls each only once (RPL-19)', async () => {
    let finish!: () => void
    const slow = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)))
    const { router } = route(
      plugin('one', () => ({ shutdown: slow })),
      plugin('two', () => ({ shutdown: () => Promise.resolve() }))
    )
    const settled = vi.fn()
    const done = router.shutdown().then(settled)
    void router.shutdown()
    await new Promise((resolve) => setTimeout(resolve))
    expect(settled).not.toHaveBeenCalled()
    finish()
    await done
    expect(slow).toHaveBeenCalledOnce()
  })

  it('rejects with every failure, once all have settled (RPL-20)', async () => {
    let finish!: () => void
    const { router } = route(
      plugin('one', () => ({
        shutdown: () => {
          throw new Error('thrown')
        }
      })),
      plugin('two', () => ({ shutdown: () => Promise.reject(new Error('rejected')) })),
      plugin('three', () => ({
        shutdown: () => new Promise<void>((resolve) => (finish = resolve))
      }))
    )
    const settled = vi.fn()
    const failed = router.shutdown().catch((error: unknown) => {
      settled()
      return error
    })
    await new Promise((resolve) => setTimeout(resolve))
    expect(settled).not.toHaveBeenCalled()
    finish()
    const error = (await failed) as AggregateError
    expect(error).toBeInstanceOf(AggregateError)
    expect(error.errors).toEqual([
      new Error('Plugin "one" failed to shut down.', { cause: new Error('thrown') }),
      new Error('Plugin "two" failed to shut down.', { cause: new Error('rejected') })
    ])
  })
})
