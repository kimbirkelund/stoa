import { describe, expect, it } from 'vitest'
import {
  encodeMessage,
  failureResponse,
  MessageDecoder,
  parseRequest,
  parseResponse,
  successResponse
} from './controlProtocol'

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)
const text = (encoded: Uint8Array): string => new TextDecoder().decode(encoded)

const ping = { id: 1, command: 'ping', args: {} }
const focus = { id: 'b', command: 'window.focus', args: { note: 'line\nbreak, é, 🚀' } }

describe('encodeMessage (RCE-10)', () => {
  it('puts a message on one line, also when a value has a line break', () => {
    const encoded = text(encodeMessage(focus))
    expect(encoded.indexOf('\n')).toBe(encoded.length - 1)
    expect(JSON.parse(encoded)).toEqual(focus)
  })
})

describe('MessageDecoder (RCE-10, RCE-13)', () => {
  it('returns every message of a chunk, in order', () => {
    const chunk = bytes(text(encodeMessage(ping)) + text(encodeMessage(focus)))
    expect(new MessageDecoder().push(chunk)).toEqual([ping, focus])
  })

  // One byte at a time also splits the characters of more than one byte.
  it('joins messages that arrive one byte at a time', () => {
    const decoder = new MessageDecoder()
    const stream = [...encodeMessage(focus), ...encodeMessage(ping)]
    expect(stream.flatMap((byte) => decoder.push(Uint8Array.of(byte)))).toEqual([focus, ping])
  })

  it('keeps the start of a message that follows a complete one', () => {
    const decoder = new MessageDecoder()
    expect(decoder.push(bytes('{"id":1}\n{"id"'))).toEqual([{ id: 1 }])
    expect(decoder.push(bytes(':2}'))).toEqual([])
    expect(decoder.push(bytes('\n'))).toEqual([{ id: 2 }])
  })

  it('accepts a line that ends in CRLF', () => {
    expect(new MessageDecoder().push(bytes('{"id":1}\r\n'))).toEqual([{ id: 1 }])
  })

  it.each([
    ['is not JSON', bytes('{"id":\n')],
    ['is empty', bytes('\n')],
    ['is not UTF-8', Uint8Array.of(0x22, 0xff, 0x22, 0x0a)]
  ])('returns undefined for a line that %s, and goes on', (_, line) => {
    const decoder = new MessageDecoder()
    expect(decoder.push(line)).toEqual([undefined])
    expect(decoder.push(encodeMessage(ping))).toEqual([ping])
  })
})

describe('parseRequest', () => {
  it.each([ping, focus])('accepts request $id', (request) => {
    expect(parseRequest(request)).toEqual({ ok: true, request })
  })

  it.each([
    ['a line that is not JSON', undefined],
    ['null', null],
    ['a list', [ping]],
    ['no id', { command: 'ping', args: {} }],
    ['a null id', { ...ping, id: null }],
    ['an id too large for a number', { ...ping, id: Infinity }],
    ['no command', { id: 1, args: {} }],
    ['a command that is not text', { ...ping, command: 1 }],
    ['no args', { id: 1, command: 'ping' }],
    ['a list as args', { ...ping, args: [] }]
  ])('refuses %s (RCE-19)', (_, message) => {
    expect(parseRequest(message)).toEqual({
      ok: false,
      response: {
        id: null,
        ok: false,
        error: { code: 'invalid-request', message: expect.any(String) as string }
      }
    })
  })
})

describe('responses', () => {
  const decode = (message: Parameters<typeof encodeMessage>[0]): unknown =>
    new MessageDecoder().push(encodeMessage(message))[0]

  it('carries the id and the result of a success (RCE-11)', () => {
    const message = decode(successResponse(1, { pid: 2 }))
    expect(message).toEqual({ id: 1, ok: true, result: { pid: 2 } })
    expect(parseResponse(message)).toEqual(message)
  })

  it('has a result also when the command returns nothing (RCE-11)', () => {
    expect(decode(successResponse(1, undefined))).toEqual({ id: 1, ok: true, result: null })
  })

  it('carries the id, the code and the message of a failure (RCE-12)', () => {
    const message = decode(failureResponse('b', 'quitting', 'On its way out.'))
    expect(message).toEqual({
      id: 'b',
      ok: false,
      error: { code: 'quitting', message: 'On its way out.' }
    })
    expect(parseResponse(message)).toEqual(message)
  })

  it.each([
    undefined,
    null,
    {},
    { ok: true, result: 1 },
    { id: null, ok: true, result: 1 },
    { id: 1, ok: true },
    { id: 1, ok: false },
    { id: 1, ok: false, error: { code: 'quitting' } },
    { id: 1, ok: 'true', result: 1 }
  ])('does not take %j for a response', (message) => {
    expect(parseResponse(message)).toBeUndefined()
  })
})
