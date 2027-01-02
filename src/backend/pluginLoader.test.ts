import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { BackendPlugin } from '@stoa/plugin-api/backend'
import { PLUGIN_API_VERSION } from '@stoa/plugin-api/shared'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { PLUGIN_LOAD_TIMEOUT_MS } from '../shared/pluginTimeout'
import { activateBackends, loadPlugins, type LoaderSystem } from './pluginLoader'

const builtin = resolve('/app/plugins')
const user = resolve('/data/plugins')
const named = resolve('/named')

const manifest = (id: string, fields: object = {}): Record<string, unknown> => ({
  id,
  name: id,
  version: '1.0.0',
  apiVersion: '1.0',
  frontend: 'frontend.js',
  ...fields
})
const withBackend = (id: string) => manifest(id, { backend: 'backend.js' })
const half = (id: string): BackendPlugin => ({ id, activate: () => ({}) })

function failure(code: string): Error {
  return Object.assign(new Error(code), { code })
}

/**
 * A file system with plugins directories: each has children by name, with the content of their
 * manifest, or the error that reading it gives. Modules are found by path, and an `Error` is thrown.
 */
function system(
  directories: Record<string, Record<string, unknown> | Error>,
  modules: Record<string, unknown> = {}
): LoaderSystem {
  const manifests = new Map<string, unknown>()
  for (const [directory, children] of Object.entries(directories)) {
    if (children instanceof Error) continue
    for (const [name, content] of Object.entries(children)) {
      manifests.set(join(directory, name, 'stoa-plugin.json'), content)
    }
  }
  const urls = new Map(
    Object.entries(modules).map(([path, module]) => [pathToFileURL(path).href, module])
  )
  const settle = <T>(value: unknown): Promise<T> =>
    value instanceof Error ? Promise.reject(value) : Promise.resolve(value as T)
  return {
    readDirectory: (path) => {
      const children = directories[path] ?? failure('ENOENT')
      return settle(children instanceof Error ? children : Object.keys(children))
    },
    readFile: (path) => {
      const content = manifests.get(path) ?? failure('ENOENT')
      return settle(
        content instanceof Error || typeof content === 'string' ? content : JSON.stringify(content)
      )
    },
    importModule: (url) => settle(urls.get(url) ?? new Error(`No module ${url}`))
  }
}

let logged: MockInstance<typeof console.error>
beforeEach(() => {
  logged = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

/** What was logged, one string for each call, with the message of an error. */
const log = (): string[] => logged.mock.calls.map((call) => call.map(String).join(' '))

const all = [{ path: builtin }, { path: user, mayBeMissing: true }, { path: named }]

describe('loadPlugins', () => {
  it('loads the plugins of every directory, with their backends (RPL-31, RPL-32)', async () => {
    const [one, two] = [half('one'), half('two')]
    const plugins = await loadPlugins(
      all,
      system(
        {
          [builtin]: { a: withBackend('one') },
          [user]: { b: withBackend('two') },
          [named]: { c: manifest('three') }
        },
        {
          [join(builtin, 'a', 'backend.js')]: { default: one },
          [join(user, 'b', 'backend.js')]: { default: two }
        }
      )
    )
    expect(plugins).toEqual([
      { manifest: withBackend('one'), directory: join(builtin, 'a'), backend: one },
      { manifest: withBackend('two'), directory: join(user, 'b'), backend: two },
      { manifest: manifest('three'), directory: join(named, 'c') }
    ])
    expect(logged).not.toHaveBeenCalled()
  })

  it('resolves a relative directory, which a module URL cannot be', async () => {
    const plugins = await loadPlugins(
      [{ path: 'relative' }],
      system({ [resolve('relative')]: { a: manifest('one') } })
    )
    expect(plugins.map(({ directory }) => directory)).toEqual([resolve('relative', 'a')])
  })

  it.each(['ENOENT', 'ENOTDIR'])(
    'ignores a child without a manifest, for which reading gives %s (RPL-33)',
    async (code) => {
      const plugins = await loadPlugins(
        [{ path: named }],
        system({ [named]: { other: failure(code), a: manifest('one') } })
      )
      expect(plugins).toHaveLength(1)
      expect(logged).not.toHaveBeenCalled()
    }
  )

  it('says nothing about a missing directory that may be missing (RPL-34)', async () => {
    const plugins = await loadPlugins(
      all,
      system({ [builtin]: { a: manifest('one') }, [named]: { b: manifest('two') } })
    )
    expect(plugins).toHaveLength(2)
    expect(logged).not.toHaveBeenCalled()
  })

  it.each([
    ['another missing directory', named, 'ENOENT'],
    ['a file', named, 'ENOTDIR'],
    ['a directory without permission, even one that may be missing', user, 'EACCES']
  ])('logs %s and loads the rest (RPL-46)', async (_what, path, code) => {
    const plugins = await loadPlugins(
      all,
      system({ [builtin]: { a: manifest('one') }, [user]: {}, [named]: {}, [path]: failure(code) })
    )
    expect(plugins).toHaveLength(1)
    expect(log()).toEqual([expect.stringContaining(path)])
    expect(log()[0]).toContain(code)
  })

  it.each([
    ['cannot be read', failure('EACCES'), 'EACCES'],
    ['is not JSON', '{', 'JSON'],
    ['is not valid', manifest('Bad Id'), '"id"'],
    [
      'has an apiVersion the host does not serve (RPL-53)',
      manifest('bad', { apiVersion: '99.0' }),
      `99.0 is not supported; the plugin API here is ${PLUGIN_API_VERSION}`
    ]
  ])('skips and logs a plugin whose manifest %s (RPL-40)', async (_what, content, reason) => {
    const plugins = await loadPlugins(
      [{ path: named }],
      system({ [named]: { bad: content, good: manifest('one') } })
    )
    expect(plugins.map(({ manifest }) => manifest.id)).toEqual(['one'])
    expect(log()).toEqual([expect.stringContaining(join(named, 'bad'))])
    expect(log()[0]).toContain(reason)
  })

  it('loads the first plugin of an id, in order of directory, then name (RPL-42, RPL-43)', async () => {
    const plugins = await loadPlugins(
      all,
      system({
        [named]: { c: manifest('one'), b: manifest('two'), d: manifest('three') },
        [user]: { z: manifest('two'), y: manifest('two') },
        [builtin]: { x: manifest('one') }
      })
    )
    expect(plugins.map(({ directory }) => directory)).toEqual([
      join(builtin, 'x'),
      join(user, 'y'),
      join(named, 'd')
    ])
    expect(log()).toEqual([
      expect.stringContaining(join(user, 'z')),
      expect.stringContaining(join(named, 'b')),
      expect.stringContaining(join(named, 'c'))
    ])
  })

  it('does not import a duplicate, nor load it in place of a plugin that fails (RPL-42)', async () => {
    const files = system(
      { [builtin]: { a: withBackend('one') }, [user]: { a: withBackend('one') } },
      { [join(user, 'a', 'backend.js')]: { default: half('one') } }
    )
    const importModule = vi.fn((url: string) => files.importModule(url))
    expect(await loadPlugins(all.slice(0, 2), { ...files, importModule })).toEqual([])
    expect(importModule).toHaveBeenCalledOnce()
  })

  it.each([
    ['cannot be imported', new Error('broken'), 'broken'],
    ['has no default export', {}, 'default export'],
    ['has another id than its manifest (RPL-23)', { default: half('other') }, '"other"']
  ])('skips and logs a plugin whose backend %s (RPL-44)', async (_what, module, reason) => {
    const plugins = await loadPlugins(
      [{ path: named }],
      system(
        { [named]: { bad: withBackend('bad'), good: withBackend('good') } },
        {
          [join(named, 'bad', 'backend.js')]: module,
          [join(named, 'good', 'backend.js')]: { default: half('good') }
        }
      )
    )
    expect(plugins.map(({ manifest }) => manifest.id)).toEqual(['good'])
    expect(log()).toEqual([expect.stringContaining(join(named, 'bad'))])
    expect(log()[0]).toContain(reason)
  })
})

describe('loadPlugins, when an import does not settle in time (RPL-44)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  /** Loads a plugin whose import is `pending`, and then one that loads at once. */
  function loadAfter(pending: Promise<unknown>) {
    const files = system(
      { [named]: { bad: withBackend('bad'), good: withBackend('good') } },
      { [join(named, 'good', 'backend.js')]: { default: half('good') } }
    )
    return loadPlugins([{ path: named }], {
      ...files,
      importModule: (url) => (url.includes('/bad/') ? pending : files.importModule(url))
    })
  }

  it('skips and logs the plugin, and loads the rest', async () => {
    const loading = loadAfter(new Promise(() => {}))
    await vi.advanceTimersByTimeAsync(PLUGIN_LOAD_TIMEOUT_MS - 1)
    expect(logged).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)

    expect((await loading).map(({ manifest }) => manifest.id)).toEqual(['good'])
    expect(log()).toEqual([expect.stringContaining(join(named, 'bad'))])
    expect(log()[0]).toContain('10 seconds')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('handles an import that fails after that', async () => {
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    try {
      let fail!: (error: Error) => void
      const loading = loadAfter(new Promise((_resolve, reject) => (fail = reject)))
      await vi.advanceTimersByTimeAsync(PLUGIN_LOAD_TIMEOUT_MS)
      await loading
      fail(new Error('late'))
      vi.useRealTimers()
      // Node reports an unhandled rejection before the next turn of the event loop.
      await new Promise((resolve) => setTimeout(resolve))
      expect(unhandled).not.toHaveBeenCalled()
      expect(logged).toHaveBeenCalledOnce()
    } finally {
      process.off('unhandledRejection', unhandled)
    }
  })

  it('leaves no timer behind when the import settles in time', async () => {
    await loadAfter(Promise.reject(new Error('broken')))
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('activateBackends', () => {
  it('returns the plugins without those whose activation failed, which it logs (RPL-44)', async () => {
    const halves = { [join(named, 'a', 'backend.js')]: { default: half('one') } }
    const plugins = await loadPlugins(
      [{ path: named }],
      system(
        { [named]: { a: withBackend('one'), b: withBackend('two'), c: manifest('three') } },
        { ...halves, [join(named, 'b', 'backend.js')]: { default: half('two') } }
      )
    )
    const activate = vi.fn((backend: BackendPlugin) => {
      if (backend.id === 'one') throw new Error('broken')
    })

    const active = activateBackends(plugins, activate)

    expect(active.map(({ manifest }) => manifest.id)).toEqual(['two', 'three'])
    expect(activate).toHaveBeenCalledTimes(2)
    expect(log()).toEqual([expect.stringContaining(join(named, 'a'))])
    expect(log()[0]).toContain('broken')
  })
})
