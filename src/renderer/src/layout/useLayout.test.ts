import { describe, expect, it, vi } from 'vitest'
import type { LayoutApi } from '../../../shared/api'
import {
  apply,
  findNode,
  initialLayout,
  ownerContext,
  type Envelope,
  type LayoutState
} from '../../../shared/layout'
import type { SectionsNode } from '../../../shared/layoutTypes/sections'
import { LayoutMirror } from './useLayout'

const DECK = 'sections-2'
const focus = (child: string): Envelope => ({ node: DECK, op: 'focus', args: { child } })
const resize = (width: number): Envelope => ({
  node: DECK,
  op: 'resize',
  args: { child: 'placeholder-3', width }
})
const add: Envelope = { node: DECK, op: 'add', args: { type: 'placeholder' } }

const after = (state: LayoutState, ...envelopes: Envelope[]): LayoutState =>
  envelopes.reduce((current, envelope) => {
    const result = apply(current, envelope, ownerContext)
    if (!result.ok) throw new Error('refused')
    return result.state
  }, state)

/** A source that answers only when told to. */
function manualSource() {
  let listener: Parameters<LayoutApi['subscribe']>[0] | undefined
  let answer!: (state: LayoutState) => void
  const sent: Envelope[] = []
  const calls: string[] = []
  const source: LayoutApi = {
    get: () => {
      calls.push('get')
      return new Promise((resolve) => (answer = resolve))
    },
    apply: (envelope) => sent.push(envelope),
    subscribe: (added) => {
      calls.push('subscribe')
      listener = added
      return () => (listener = undefined)
    }
  }
  return {
    source,
    sent,
    calls,
    change: (state: LayoutState, seq: number) => listener?.(structuredClone(state), seq),
    answer: async (state: LayoutState) => {
      answer(structuredClone(state))
      await Promise.resolve()
    },
    connected: () => listener !== undefined
  }
}

async function connectedMirror() {
  const manual = manualSource()
  const mirror = new LayoutMirror(manual.source)
  const listener = vi.fn()
  const unsubscribe = mirror.subscribe(listener)
  await manual.answer(initialLayout())
  listener.mockClear()
  const deck = () => findNode(mirror.getState()!, DECK) as SectionsNode
  return { ...manual, mirror, listener, unsubscribe, deck }
}

describe('LayoutMirror', () => {
  it('has no layout until the source answers, and subscribes before it asks', async () => {
    const { source, calls, answer } = manualSource()
    const mirror = new LayoutMirror(source)
    const listener = vi.fn()
    mirror.subscribe(listener)
    expect(mirror.getState()).toBeNull()
    expect(calls).toEqual(['subscribe', 'get'])
    await answer(initialLayout())
    expect(mirror.getState()).toEqual(initialLayout())
    expect(listener).toHaveBeenCalledOnce()
  })

  it('ignores the answer when a change came before it', async () => {
    const { source, change, answer } = manualSource()
    const mirror = new LayoutMirror(source)
    mirror.subscribe(() => {})
    const changed = after(initialLayout(), resize(400))
    change(changed, 0)
    await answer(initialLayout())
    expect(mirror.getState()).toEqual(changed)
  })

  it('shows an own operation at once and sends it (RWB-27)', async () => {
    const { mirror, deck, sent, listener } = await connectedMirror()
    mirror.apply(focus('placeholder-4'))
    expect(deck().focusedId).toBe('placeholder-4')
    expect(listener).toHaveBeenCalledOnce()
    expect(sent).toEqual([focus('placeholder-4')])
  })

  it('keeps a newer own operation when an older one is acknowledged (RWB-27)', async () => {
    const { mirror, deck, change } = await connectedMirror()
    mirror.apply(resize(400))
    mirror.apply(focus('placeholder-4'))
    const first = after(initialLayout(), resize(400))
    change(first, 1)
    expect(deck().focusedId).toBe('placeholder-4')
    // Acknowledged, so it is not applied again over a later change from elsewhere.
    change(after(first, focus('placeholder-4'), focus('placeholder-3')), 2)
    expect(deck().focusedId).toBe('placeholder-3')
    expect(deck().sections[0].width).toBe(400)
  })

  it('shows an operation that needs an id when the source has carried it out', async () => {
    const { mirror, deck, change } = await connectedMirror()
    mirror.apply(add)
    expect(deck().sections).toHaveLength(2)
    change(after(initialLayout(), add), 1)
    expect(deck().focusedId).toBe('placeholder-5')
  })

  it('sends an operation that the mirror refuses, without showing or keeping it', async () => {
    const { mirror, deck, sent, change } = await connectedMirror()
    mirror.apply(focus('placeholder-5'))
    expect(sent).toHaveLength(1)
    // It would apply to this layout.
    change(after(initialLayout(), add, focus('placeholder-3')), 0)
    expect(deck().focusedId).toBe('placeholder-3')
  })

  it('does not apply again what a source acknowledged before `apply` returned', () => {
    let state = initialLayout()
    let seq = 0
    let listener: Parameters<LayoutApi['subscribe']>[0] = () => {}
    const mirror = new LayoutMirror({
      get: () => Promise.resolve(state),
      apply: (envelope) => {
        state = after(state, envelope)
        listener(structuredClone(state), ++seq)
        return seq
      },
      subscribe: (added) => {
        listener = added
        return () => {}
      }
    })
    mirror.subscribe(() => {})
    mirror.apply(focus('placeholder-4'))
    expect(mirror.getState()).toEqual(state)
    state = after(state, focus('placeholder-3'))
    listener(structuredClone(state), seq)
    expect(mirror.getState()).toEqual(state)
  })

  it('disconnects without listeners, and starts from a new answer when connected again', async () => {
    const { mirror, deck, unsubscribe, connected, answer } = await connectedMirror()
    mirror.apply(focus('placeholder-4'))
    unsubscribe()
    expect(connected()).toBe(false)
    mirror.subscribe(() => {})
    await answer(after(initialLayout(), focus('placeholder-4'), focus('placeholder-3')))
    expect(deck().focusedId).toBe('placeholder-3')
  })
})
