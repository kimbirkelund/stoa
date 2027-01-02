import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WindowCommandRequest } from '../../shared/api'
import { failureResponse, successResponse } from '../../shared/controlProtocol'
import { windowOnlyCommands } from '../../shared/commands'
import { CommandRegistry } from './registry'
import { ANSWER_LIMIT_MS, WindowCommands } from './windowCommands'

// Unit tier: sending a command to the window and taking its answer (RCM-26, RCM-28), quitting
// (RCM-29) and the directions of `sections.scroll` (RCM-22).
const DECK = 'sections-2'

function setup({ ready = true } = {}) {
  const sent: WindowCommandRequest[] = []
  const app = { quitting: false }
  let windowIsReady = (): void => {}
  const windowsReady = new Promise<void>((resolve) => {
    windowIsReady = resolve
  })
  if (ready) windowIsReady()
  const commands = new WindowCommands({
    windowsReady,
    isQuitting: () => app.quitting,
    send: (request) => void sent.push(request)
  })
  const registry = new CommandRegistry(() => 'sections')
  commands.registerIn(registry)
  // As the endpoint does, so that a handler that throws rejects too.
  const run = async (id = 'sections.enterContent', args = {}): Promise<unknown> =>
    await registry.run(id, DECK, args)
  const startQuit = (): void => {
    app.quitting = true
    commands.quitStarted()
  }
  return { app, commands, registry, run, sent, startQuit, windowIsReady }
}

const code = (value: string): unknown => expect.objectContaining({ code: value })
const settle = (): Promise<unknown> => vi.advanceTimersByTimeAsync(0)

describe('WindowCommands', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('registers the window-only commands (RCM-21)', () => {
    expect(setup().registry.list()).toEqual(windowOnlyCommands)
  })

  it('sends the command and answers with the result of the window', async () => {
    const { commands, run, sent } = setup()
    const result = run('sections.scroll', { direction: 'left' })
    await settle()
    expect(sent).toEqual([
      {
        id: expect.any(Number) as number,
        command: 'sections.scroll',
        node: DECK,
        args: { direction: 'left' }
      }
    ])
    commands.answered(successResponse(sent[0].id, null))
    await expect(result).resolves.toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('answers with the error of the window', async () => {
    const { commands, run, sent } = setup()
    const result = expect(run()).rejects.toMatchObject({ code: 'not-shown', message: 'Hidden.' })
    await settle()
    commands.answered(failureResponse(sent[0].id, 'not-shown', 'Hidden.'))
    await result
  })

  it('gives each answer to its own command, in any order', async () => {
    const { commands, run, sent } = setup()
    const results = [run(), run()]
    await settle()
    commands.answered(successResponse(sent[1].id, 'second'))
    commands.answered(successResponse(sent[0].id, 'first'))
    await expect(Promise.all(results)).resolves.toEqual(['first', 'second'])
  })

  it.each(['up', ''])(
    'refuses the direction "%s" and sends nothing (RCM-22)',
    async (direction) => {
      const { run, sent } = setup()
      await expect(run('sections.scroll', { direction })).rejects.toEqual(code('invalid-args'))
      expect(sent).toEqual([])
    }
  )

  it('waits for the window, and counts the time from sending (RCM-26, RCM-28)', async () => {
    const { commands, run, sent, windowIsReady } = setup({ ready: false })
    const result = run()
    await vi.advanceTimersByTimeAsync(2 * ANSWER_LIMIT_MS)
    expect(sent).toEqual([])
    windowIsReady()
    await vi.advanceTimersByTimeAsync(ANSWER_LIMIT_MS - 1)
    commands.answered(successResponse(sent[0].id, null))
    await expect(result).resolves.toBeNull()
  })

  it('ends in timeout after 5 seconds and drops a late answer (RCM-28)', async () => {
    const { commands, run, sent } = setup()
    const result = expect(run()).rejects.toEqual(code('timeout'))
    await vi.advanceTimersByTimeAsync(5000)
    await result
    expect(() => commands.answered(successResponse(sent[0].id, null))).not.toThrow()
  })

  it('ignores what is no answer to a command', async () => {
    const { commands, run, sent } = setup()
    const result = run()
    await settle()
    for (const message of [undefined, null, 'x', { id: sent[0].id }, successResponse(99, null)]) {
      commands.answered(message)
    }
    commands.answered(successResponse(sent[0].id, 'real'))
    await expect(result).resolves.toBe('real')
  })

  it('answers with the error when sending fails', async () => {
    const commands = new WindowCommands({
      windowsReady: Promise.resolve(),
      isQuitting: () => false,
      send: () => {
        throw new Error('No window.')
      }
    })
    await expect(commands.run('sections.enterContent', DECK, {})).rejects.toThrow('No window.')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('refuses a command while quitting (RCM-29)', async () => {
    const { run, sent, startQuit } = setup()
    startQuit()
    await expect(run()).rejects.toEqual(code('quitting'))
    expect(sent).toEqual([])
  })

  it('ends a command that waits for its answer when the quit starts (RCM-29)', async () => {
    const { run, sent, startQuit } = setup()
    const result = expect(run()).rejects.toEqual(code('quitting'))
    await settle()
    expect(sent).toHaveLength(1)
    startQuit()
    await result
    expect(vi.getTimerCount()).toBe(0)
  })

  it('ends a command that waits for the window when the quit starts (RCM-29)', async () => {
    const { run, sent, startQuit, windowIsReady } = setup({ ready: false })
    const result = expect(run()).rejects.toEqual(code('quitting'))
    startQuit()
    await result
    windowIsReady()
    await settle()
    expect(sent).toEqual([])
  })

  it('runs commands again after a cancelled quit', async () => {
    const { app, commands, run, sent, startQuit } = setup()
    startQuit()
    app.quitting = false
    const result = run()
    await settle()
    commands.answered(successResponse(sent[0].id, null))
    await expect(result).resolves.toBeNull()
  })
})
