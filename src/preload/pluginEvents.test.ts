import { expect, it, vi } from 'vitest'
import { PluginEvents } from './pluginEvents'

it('delivers to the listeners for the plugin and name only (RPL-11, RPL-16)', () => {
  const events = new PluginEvents()
  const [first, second, otherName, otherPlugin] = [vi.fn(), vi.fn(), vi.fn(), vi.fn()]
  events.on('one', 'data', first)
  events.on('one', 'data', second)
  events.on('one', 'exit', otherName)
  events.on('two', 'data', otherPlugin)
  events.deliver('one', 'data', ['text', 2])
  expect(first.mock.calls).toEqual([['text', 2]])
  expect(second.mock.calls).toEqual([['text', 2]])
  expect(otherName).not.toHaveBeenCalled()
  expect(otherPlugin).not.toHaveBeenCalled()
})

it('no longer calls an unsubscribed listener, also during the same event (RPL-16)', () => {
  const events = new PluginEvents()
  const listener = vi.fn()
  events.on('one', 'data', () => stop())
  const stop = events.on('one', 'data', listener)
  events.on('one', 'data', listener)
  events.deliver('one', 'data', [])
  expect(listener).toHaveBeenCalledOnce()
})

it('logs a throwing listener and still calls the others', () => {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
  const events = new PluginEvents()
  const second = vi.fn()
  const failure = new Error('broken')
  events.on('one', 'data', () => {
    throw failure
  })
  events.on('one', 'data', second)
  events.deliver('one', 'data', [])
  expect(second).toHaveBeenCalledOnce()
  expect(logged).toHaveBeenCalledWith(expect.any(String), failure)
  logged.mockRestore()
})
