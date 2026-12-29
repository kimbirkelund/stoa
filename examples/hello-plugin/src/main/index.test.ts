import type { ClientId } from '@stoa/plugin-api/shared'
import { Loopback } from '@stoa/plugin-api/testing'
import { expect, it, vi } from 'vitest'
import plugin from './index'

const window1 = 'window-1' as ClientId
const window2 = 'window-2' as ClientId

it('answers with a greeting', async () => {
  const channel = new Loopback(plugin).channelFor(window1)
  await expect(channel.invoke('greet', 'Ada')).resolves.toBe('Hello, Ada!')
})

it('emits an event to the calling window only', async () => {
  const loopback = new Loopback(plugin)
  const caller = vi.fn()
  const other = vi.fn()
  loopback.channelFor(window1).on('greeted', caller)
  loopback.channelFor(window2).on('greeted', other)

  await loopback.channelFor(window1).invoke('greet', 'Ada')

  expect(caller.mock.calls).toEqual([['Greeted Ada']])
  expect(other).not.toHaveBeenCalled()
})

it.each([[''], [42], [undefined]])('refuses %j as a name', async (name) => {
  const channel = new Loopback(plugin).channelFor(window1)
  await expect(channel.invoke('greet', name)).rejects.toThrow('A name is required.')
})
