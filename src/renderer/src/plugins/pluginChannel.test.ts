import { describe, expect, it, vi } from 'vitest'
import type { PluginBridge } from '../../../shared/pluginIpc'
import { pluginChannel } from './pluginChannel'

function fakeBridge() {
  return {
    list: vi.fn<PluginBridge['list']>(),
    invoke: vi.fn<PluginBridge['invoke']>(),
    send: vi.fn<PluginBridge['send']>(),
    on: vi.fn<PluginBridge['on']>()
  }
}

describe('pluginChannel', () => {
  it('passes everything on under its own plugin id (RPL-11)', async () => {
    const bridge = fakeBridge()
    const stop = vi.fn()
    const listener = vi.fn()
    bridge.invoke.mockResolvedValue({ ok: true, value: 'result' })
    bridge.on.mockReturnValue(stop)
    const channel = pluginChannel(bridge, 'one')

    await expect(channel.invoke('create', 1, 'x')).resolves.toBe('result')
    expect(bridge.invoke).toHaveBeenCalledWith('one', 'create', 1, 'x')
    channel.send('write', 'text')
    expect(bridge.send).toHaveBeenCalledWith('one', 'write', 'text')
    expect(channel.on('data', listener)).toBe(stop)
    expect(bridge.on).toHaveBeenCalledWith('one', 'data', listener)
  })

  it('rejects with exactly the message of a failed call (RPL-14)', async () => {
    const bridge = fakeBridge()
    bridge.invoke.mockResolvedValue({ ok: false, message: 'no such file' })
    await expect(pluginChannel(bridge, 'one').invoke('open')).rejects.toEqual(
      new Error('no such file')
    )
  })

  it('rejects when the bridge throws, as for a value that cannot be cloned (RPL-26)', async () => {
    const bridge = fakeBridge()
    bridge.invoke.mockImplementation(() => {
      throw new Error('could not be cloned')
    })
    await expect(pluginChannel(bridge, 'one').invoke('open')).rejects.toThrow('could not be cloned')
  })
})
