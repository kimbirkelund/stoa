import { useMemo, useSyncExternalStore } from 'react'
import type { LayoutApi } from '../../../shared/api'
import {
  apply,
  mirrorContext,
  reconcile,
  type Envelope,
  type LayoutState
} from '../../../shared/layout'

type Pending = Envelope & { seq: number }

/**
 * The window's mirror of the layout, which `source` owns (RWB-22): it shows the window's own operations
 * at once (RWB-27) and every other change when the source reports it (RWB-28). A store outside React;
 * `subscribe` and `getState` fit `useSyncExternalStore`. Connected to the source while it has listeners.
 */
export class LayoutMirror {
  private state: LayoutState | null = null
  /** The operations sent that the source has not acknowledged, oldest first. */
  private pending: Pending[] = []
  private acknowledged = 0
  private readonly listeners = new Set<() => void>()
  private disconnect: (() => void) | undefined

  constructor(private readonly source: LayoutApi) {}

  /** The layout to show; null until the source has answered. */
  readonly getState = (): LayoutState | null => this.state

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    this.disconnect ??= this.connect()
    return () => {
      this.listeners.delete(listener)
      if (this.listeners.size > 0) return
      this.disconnect?.()
      this.disconnect = undefined
    }
  }

  readonly apply = (envelope: Envelope): void => {
    const seq = this.source.apply(envelope)
    // A source that answers at once has already reported the result.
    if (seq <= this.acknowledged) return
    if (this.state) {
      const result = apply(this.state, envelope, mirrorContext)
      if (!result.ok && result.reason === 'refused') return
      if (result.ok) this.state = result.state
    }
    this.pending.push({ ...envelope, seq })
    this.notify()
  }

  private connect(): () => void {
    // What was acknowledged while not connected went unheard; the answer to `get` includes it.
    this.pending = []
    let waiting = true
    const unsubscribe = this.source.subscribe((state, seq) => {
      waiting = false
      this.acknowledged = seq
      this.take(state)
    })
    this.source.get().then(
      (state) => {
        // A change that came first is at least as new.
        if (waiting) this.take(state)
      },
      (error: unknown) => console.error('Getting the layout failed', error)
    )
    return () => {
      waiting = false
      unsubscribe()
    }
  }

  private take(state: LayoutState): void {
    const unacknowledged = this.pending.filter(({ seq }) => seq > this.acknowledged)
    const mirror = reconcile(state, unacknowledged)
    this.state = mirror.state
    this.pending = mirror.pending
    this.notify()
  }

  private notify(): void {
    for (const listener of [...this.listeners]) listener()
  }
}

/** The layout that `source` owns, null until it is known, and the mirror to change it through. */
export function useLayout(source: LayoutApi): { layout: LayoutState | null; mirror: LayoutMirror } {
  const mirror = useMemo(() => new LayoutMirror(source), [source])
  return { layout: useSyncExternalStore(mirror.subscribe, mirror.getState), mirror }
}
