import { describe, expect, it, vi } from 'vitest'
import type { RendererHost, RendererPlugin, SectionType } from '@stoa/plugin-api/renderer'
import type { BuiltinPlugin } from '../../shared/builtinPlugin'
import type { PluginBridge } from '../../shared/pluginIpc'
import { activateBuiltinPlugins } from './builtinPlugins'

function fakeBridge() {
  return {
    invoke: vi.fn<PluginBridge['invoke']>().mockResolvedValue({ ok: true, value: 'result' }),
    send: vi.fn<PluginBridge['send']>(),
    on: vi.fn<PluginBridge['on']>()
  }
}

const sectionType = (id: string): SectionType => ({
  id,
  label: id,
  defaultWidth: 300,
  create: () => ({ attach: () => {}, detach: () => {}, dispose: () => {} })
})

/** A plugin with only a renderer half (RPL-3). */
function builtin(
  id: string,
  activate: RendererPlugin['activate'] = () => ({ sectionTypes: [] }),
  halfId = id
): BuiltinPlugin<RendererPlugin> {
  return {
    manifest: { id, name: id, version: '1.0.0', apiVersion: 1, renderer: 'renderer.js' },
    half: { id: halfId, activate }
  }
}

describe('activateBuiltinPlugins', () => {
  it('activates the plugins shipped with the app (RPL-4)', () => {
    const ids = activateBuiltinPlugins(fakeBridge()).map(({ id }) => id)
    expect(ids).toHaveLength(2)
    expect(ids[0]).toBe('placeholder')
  })

  it('returns the section types of every plugin, in order (RPL-5)', () => {
    const [a, b, c] = ['a', 'b', 'c'].map(sectionType)
    const types = activateBuiltinPlugins(fakeBridge(), [
      builtin('one', () => ({ sectionTypes: [a, b] })),
      builtin('none'),
      builtin('two', () => ({ sectionTypes: [c] }))
    ])
    expect(types).toEqual([a, b, c])
  })

  it('gives each plugin a channel bound to its own id (RPL-5, RPL-11)', async () => {
    const bridge = fakeBridge()
    const hosts: RendererHost[] = []
    const keepHost = (host: RendererHost) => {
      hosts.push(host)
      return { sectionTypes: [] }
    }
    activateBuiltinPlugins(bridge, [builtin('one', keepHost), builtin('two', keepHost)])
    const listener = vi.fn()
    await expect(hosts[0].channel.invoke('create', 1)).resolves.toBe('result')
    hosts[1].channel.send('write', 2)
    hosts[1].channel.on('data', listener)
    expect(bridge.invoke.mock.calls).toEqual([['one', 'create', 1]])
    expect(bridge.send.mock.calls).toEqual([['two', 'write', 2]])
    expect(bridge.on.mock.calls).toEqual([['two', 'data', listener]])
  })

  it('refuses a half with another id than its manifest (RPL-23)', () => {
    const activate = vi.fn(() => ({ sectionTypes: [] }))
    const mismatched = builtin('one', activate, 'other')
    expect(() => activateBuiltinPlugins(fakeBridge(), [mismatched])).toThrow('"other"')
    expect(activate).not.toHaveBeenCalled()
  })

  it('refuses an id already in use (RPL-23)', () => {
    const second = vi.fn(() => ({ sectionTypes: [] }))
    expect(() =>
      activateBuiltinPlugins(fakeBridge(), [builtin('one'), builtin('one', second)])
    ).toThrow('"one"')
    expect(second).not.toHaveBeenCalled()
  })

  it('stops at the first plugin that cannot be activated (RPL-27)', () => {
    const after = vi.fn(() => ({ sectionTypes: [] }))
    const failing = builtin('failing', () => {
      throw new Error('broken')
    })
    expect(() => activateBuiltinPlugins(fakeBridge(), [failing, builtin('after', after)])).toThrow(
      'broken'
    )
    expect(after).not.toHaveBeenCalled()
  })
})
