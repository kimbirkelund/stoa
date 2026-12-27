import { describe, expect, it } from 'vitest'
import { parsePluginCall, toReply, unwrapReply } from './pluginIpc'

describe('parsePluginCall', () => {
  it('returns the parts of a call', () => {
    expect(parsePluginCall(['one', 'create', [1, 'x']])).toEqual({
      pluginId: 'one',
      name: 'create',
      args: [1, 'x']
    })
  })

  it.each([
    [[]],
    [['one']],
    [['one', 'create']],
    [[1, 'create', []]],
    [['one', null, []]],
    [['one', 'create', 'text']],
    [['one', 'create', { length: 1 }]]
  ])('refuses %j', (payload) => {
    expect(() => parsePluginCall(payload)).toThrow('Malformed plugin call.')
  })
})

describe('a reply', () => {
  it('carries a result', async () => {
    const reply = await toReply(() => Promise.resolve({ items: [1] }))
    expect(unwrapReply(reply)).toEqual({ items: [1] })
  })

  it('carries only the message of an error (RPL-14)', async () => {
    const failure = Object.assign(new TypeError('no such file'), { code: 'ENOENT' })
    const reply = await toReply(() => Promise.reject(failure))
    expect(reply).toEqual({ ok: false, message: 'no such file' })
    let thrown: unknown
    try {
      unwrapReply(reply)
    } catch (error) {
      thrown = error
    }
    expect(thrown).toEqual(new Error('no such file'))
    expect(thrown).not.toBeInstanceOf(TypeError)
  })

  it('carries a synchronous throw, and something thrown that is not an error', async () => {
    const reply = await toReply(() => {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- plugins can throw anything
      throw 'text'
    })
    expect(reply).toEqual({ ok: false, message: 'text' })
  })
})
