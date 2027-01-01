import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import type { FrontendHost, FrontendPlugin, SectionType } from '@stoa/plugin-api/frontend'
import type { PluginManifest } from '@stoa/plugin-api/shared'
import type { PluginBridge } from '../../shared/pluginIpc'
import { PLUGIN_LOAD_TIMEOUT_MS } from '../../shared/pluginTimeout'
import { loadPlugins, type PluginPage } from './pluginLoader'

const manifest = (id: string, fields: Partial<PluginManifest> = {}): PluginManifest => ({
  id,
  name: id,
  version: '1.0.0',
  apiVersion: '2.0',
  frontend: 'frontend.js',
  ...fields
})
const styled = (id: string) => manifest(id, { stylesheet: 'frontend.css' })

const sectionType = (id: string): SectionType => ({
  id,
  label: id,
  defaultWidth: 300,
  create: () => ({ attach: () => {}, detach: () => {}, dispose: () => {} })
})

/** The module of a plugin frontend that contributes one section type, named after it. */
const half = (
  id: string,
  activate: FrontendPlugin['activate'] = () => ({ sectionTypes: [sectionType(id)] })
) => ({ default: { id, activate } })

function fakeBridge(...manifests: PluginManifest[]) {
  return {
    list: vi.fn<PluginBridge['list']>().mockResolvedValue(manifests),
    invoke: vi.fn<PluginBridge['invoke']>().mockResolvedValue({ ok: true, value: 'result' }),
    send: vi.fn<PluginBridge['send']>(),
    on: vi.fn<PluginBridge['on']>()
  }
}

/**
 * A page that finds modules and stylesheets by URL. A promise is waited for; a missing module fails to
 * load, and a stylesheet loads unless it is given.
 */
function fakePage(modules: Record<string, unknown>, sheets: Record<string, Promise<void>> = {}) {
  const linked: string[] = []
  const page: PluginPage = {
    addStylesheet: (url) => {
      linked.push(url)
      return {
        loaded: sheets[url] ?? Promise.resolve(),
        remove: () => void linked.splice(linked.indexOf(url), 1)
      }
    },
    importModule: async (url) => {
      if (!(url in modules)) throw new Error(`No module ${url}`)
      return await modules[url]
    }
  }
  return { page, linked }
}

const ids = (types: SectionType[]): string[] => types.map(({ id }) => id)

let logged: MockInstance<typeof console.error>
beforeEach(() => {
  logged = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

const log = (): string[] => logged.mock.calls.map((call) => call.map(String).join(' '))

describe('loadPlugins', () => {
  it('returns the section types of every plugin, in the order of the plugins (RPL-5)', async () => {
    const [a, b, c] = ['a', 'b', 'c'].map(sectionType)
    const activated: string[] = []
    const contributing = (id: string, sectionTypes: SectionType[]) =>
      half(id, () => {
        activated.push(id)
        return { sectionTypes }
      })
    let finish!: (module: unknown) => void
    const { page } = fakePage({
      'stoa-plugin://one/frontend.js': new Promise((resolve) => (finish = resolve)),
      'stoa-plugin://none/frontend.js': contributing('none', []),
      'stoa-plugin://two/dist/r.js': contributing('two', [c])
    })
    const loading = loadPlugins(
      fakeBridge(manifest('one'), manifest('none'), manifest('two', { frontend: 'dist/r.js' })),
      page
    )
    // The others are loaded by now.
    await new Promise((resolve) => setTimeout(resolve))
    finish(contributing('one', [a, b]))
    expect(await loading).toEqual([a, b, c])
    expect(activated).toEqual(['one', 'none', 'two'])
    expect(logged).not.toHaveBeenCalled()
  })

  it('passes over a plugin without a frontend (RPL-3)', async () => {
    const { page } = fakePage({})
    const backendOnly = manifest('backend-only', { frontend: undefined, backend: 'backend.js' })
    expect(await loadPlugins(fakeBridge(backendOnly), page)).toEqual([])
    expect(logged).not.toHaveBeenCalled()
  })

  it('gives each plugin a channel bound to its own id (RPL-5, RPL-11)', async () => {
    const hosts: FrontendHost[] = []
    const keepHost = (host: FrontendHost) => {
      hosts.push(host)
      return { sectionTypes: [] }
    }
    const bridge = fakeBridge(manifest('one'), manifest('two'))
    const { page } = fakePage({
      'stoa-plugin://one/frontend.js': half('one', keepHost),
      'stoa-plugin://two/frontend.js': half('two', keepHost)
    })
    await loadPlugins(bridge, page)
    const listener = vi.fn()
    await expect(hosts[0].channel.invoke('create', 1)).resolves.toBe('result')
    hosts[1].channel.send('write', 2)
    hosts[1].channel.on('data', listener)
    expect(bridge.invoke.mock.calls).toEqual([['one', 'create', 1]])
    expect(bridge.send.mock.calls).toEqual([['two', 'write', 2]])
    expect(bridge.on.mock.calls).toEqual([['two', 'data', listener]])
  })

  it('activates a plugin only once its stylesheet applies (RPL-36)', async () => {
    const activate = vi.fn(() => ({ sectionTypes: [] }))
    let apply!: () => void
    const { page, linked } = fakePage(
      { 'stoa-plugin://one/frontend.js': half('one', activate) },
      { 'stoa-plugin://one/frontend.css': new Promise((resolve) => (apply = resolve)) }
    )
    const loading = loadPlugins(fakeBridge(styled('one')), page)
    await new Promise((resolve) => setTimeout(resolve))
    expect(activate).not.toHaveBeenCalled()
    apply()
    await loading
    expect(activate).toHaveBeenCalledOnce()
    expect(linked).toEqual(['stoa-plugin://one/frontend.css'])
  })

  /** A frontend that contributes a good section type, and then one with `fields` changed. */
  const contributing = (fields: object | null) =>
    half('bad', () => ({
      sectionTypes: [
        sectionType('fine'),
        (fields && { ...sectionType('odd'), ...fields }) as SectionType
      ]
    }))
  const throwing = () => {
    throw new Error('broken')
  }
  it.each([
    ['cannot be imported', undefined, 'No module'],
    ['has no default export', {}, 'default export'],
    ['has another id than its manifest (RPL-23)', half('other'), '"other"'],
    ['throws when activated', half('bad', throwing), 'broken'],
    ['returns nothing', half('bad', (() => {}) as never), 'contribution'],
    ['returns no list of section types', half('bad', (() => ({})) as never), 'contribution'],
    ['contributes nothing as a section type (RPL-49)', contributing(null), 'section type'],
    [
      'contributes a section type without an id (RPL-49)',
      contributing({ id: undefined }),
      'section type'
    ],
    [
      'contributes a section type without a label (RPL-49)',
      contributing({ label: 5 }),
      'section type'
    ],
    [
      'contributes a section type without a width (RPL-49)',
      contributing({ defaultWidth: '300' }),
      'section type'
    ],
    [
      'contributes a section type of no finite width (RPL-49)',
      contributing({ defaultWidth: NaN }),
      'section type'
    ],
    [
      'contributes a section type without create (RPL-49)',
      contributing({ create: {} }),
      'section type'
    ],
    [
      'contributes a section type id twice',
      half('bad', () => ({ sectionTypes: [sectionType('x'), sectionType('x')] })),
      '"x"'
    ],
    [
      'contributes a section type with the reserved id tabs (RPL-57)',
      contributing({ id: 'tabs' }),
      '"tabs" is reserved'
    ],
    [
      'contributes a section type with the reserved id sections (RPL-57)',
      contributing({ id: 'sections' }),
      '"sections" is reserved'
    ]
  ])(
    'skips and logs a plugin whose frontend %s, and its styles (RPL-45)',
    async (_what, module, reason) => {
      const { page, linked } = fakePage({
        ...(module && { 'stoa-plugin://bad/frontend.js': module }),
        'stoa-plugin://good/frontend.js': half('good')
      })
      const types = await loadPlugins(fakeBridge(styled('bad'), styled('good')), page)
      expect(ids(types)).toEqual(['good'])
      expect(linked).toEqual(['stoa-plugin://good/frontend.css'])
      expect(log()).toEqual([expect.stringContaining('"bad"')])
      expect(log()[0]).toContain(reason)
    }
  )

  it('skips and logs a plugin that contributes the section type of an earlier one (RPL-50)', async () => {
    const first = sectionType('shared')
    const { page, linked } = fakePage({
      'stoa-plugin://one/frontend.js': half('one', () => ({ sectionTypes: [first] })),
      'stoa-plugin://two/frontend.js': half('two', () => ({
        sectionTypes: [sectionType('other'), sectionType('shared')]
      })),
      // Its id is free, because the plugin that also has it was skipped.
      'stoa-plugin://four/frontend.js': half('four', () => ({
        sectionTypes: [sectionType('other')]
      }))
    })
    const types = await loadPlugins(
      fakeBridge(manifest('one'), styled('two'), manifest('four')),
      page
    )
    expect(ids(types)).toEqual(['shared', 'other'])
    expect(types[0]).toBe(first)
    expect(linked).toEqual([])
    expect(log()).toEqual([expect.stringMatching(/"two".*"shared"/)])
  })

  it('skips and logs a plugin whose stylesheet cannot be loaded (RPL-45)', async () => {
    const activate = vi.fn(() => ({ sectionTypes: [] }))
    const { page, linked } = fakePage(
      {
        'stoa-plugin://bad/frontend.js': half('bad', activate),
        'stoa-plugin://good/frontend.js': half('good')
      },
      { 'stoa-plugin://bad/frontend.css': Promise.reject(new Error('no styles')) }
    )
    const types = await loadPlugins(fakeBridge(styled('bad'), manifest('good')), page)
    expect(ids(types)).toEqual(['good'])
    expect(activate).not.toHaveBeenCalled()
    expect(linked).toEqual([])
    expect(log()).toEqual([expect.stringMatching(/"bad".*no styles/)])
  })
})

describe('loadPlugins, when a frontend does not load in time (RPL-48)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('skips every one that hangs, on its import or its stylesheet, after one wait', async () => {
    const never = new Promise<never>(() => {})
    const { page, linked } = fakePage(
      {
        'stoa-plugin://import/frontend.js': never,
        'stoa-plugin://style/frontend.js': half('style'),
        'stoa-plugin://good/frontend.js': half('good')
      },
      { 'stoa-plugin://style/frontend.css': never }
    )
    const loading = loadPlugins(
      fakeBridge(manifest('import'), styled('style'), manifest('good')),
      page
    )
    await vi.advanceTimersByTimeAsync(PLUGIN_LOAD_TIMEOUT_MS - 1)
    expect(logged).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)

    expect(ids(await loading)).toEqual(['good'])
    expect(linked).toEqual([])
    expect(log()).toEqual([
      expect.stringMatching(/"import".*10 seconds/),
      expect.stringMatching(/"style".*10 seconds/)
    ])
    expect(vi.getTimerCount()).toBe(0)
  })
})
