import { describe, expect, it, vi } from 'vitest'
import type { CommandsApi, WindowCommandRequest } from '../../../shared/api'
import { windowOnlyCommands } from '../../../shared/commands'
import type { ControlResponse } from '../../../shared/controlProtocol'
import { serveFrontendCommands } from './frontendCommands'

// Unit tier: which function of the shown deck each command calls, and the answers (RCM-21, RCM-27).
// What the functions do is proven by the stories of the deck.
function setup({ shown = true } = {}) {
  const deck = { enterContent: vi.fn(), leaveContent: vi.fn(), scrollBy: vi.fn() }
  const answers: ControlResponse[] = []
  const listeners = new Set<(request: WindowCommandRequest) => void>()
  const source: CommandsApi = {
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    listening: () => {},
    answer: (response) => void answers.push(response)
  }
  const stop = serveFrontendCommands(source, {
    id: shown ? 'deck' : undefined,
    handle: { current: shown ? deck : null }
  })
  const request = (command: string, node = 'deck', args = {}): ControlResponse | undefined => {
    for (const listener of listeners) listener({ id: 7, command, node, args })
    return answers.pop()
  }
  return { deck, request, stop }
}

const success = { id: 7, ok: true, result: null }
const failure = (code: string): unknown => ({
  id: 7,
  ok: false,
  error: { code, message: expect.any(String) as string }
})

describe('serveFrontendCommands', () => {
  it('calls the function of the deck for each command', () => {
    const { deck, request } = setup()
    expect(request('sections.enterContent')).toEqual(success)
    expect(deck.enterContent).toHaveBeenCalledOnce()
    expect(request('sections.leaveContent')).toEqual(success)
    expect(deck.leaveContent).toHaveBeenCalledOnce()
    expect(request('sections.scroll', 'deck', { direction: 'right' })).toEqual(success)
    expect(deck.scrollBy.mock.calls).toEqual([['right']])
  })

  it('knows every window-only command (RCM-21)', () => {
    const { request } = setup()
    for (const { id } of windowOnlyCommands) expect(request(id)).toEqual(success)
  })

  it('answers not-shown for another node, and when no deck is shown (RCM-27)', () => {
    const { deck, request } = setup()
    expect(request('sections.enterContent', 'other')).toEqual(failure('not-shown'))
    expect(deck.enterContent).not.toHaveBeenCalled()
    expect(setup({ shown: false }).request('sections.enterContent')).toEqual(failure('not-shown'))
  })

  it('answers an unknown command and a failure with their codes', () => {
    const { deck, request } = setup()
    expect(request('sections.nope')).toEqual(failure('unknown-command'))
    deck.enterContent.mockImplementation(() => {
      throw new Error('Broken.')
    })
    expect(request('sections.enterContent')).toEqual(failure('command-failed'))
  })

  it('answers nothing after it has ended', () => {
    const { request, stop } = setup()
    stop()
    expect(request('sections.enterContent')).toBeUndefined()
  })
})
