// The owner of the layout (RWB-22): it holds the one layout of the process, in memory only
// (RWB-11), applies the operations that windows send or that start in the backend, and tells the
// windows. No Electron here.
import {
  apply,
  initialLayout,
  ownerContext,
  type ApplyResult,
  type Envelope,
  type LayoutState
} from '../shared/layout'

/** Sends a window the layout, and the number of the last operation handled from its page. */
export type SendLayout = (state: LayoutState, seq: number) => void

interface LayoutWindow {
  send: SendLayout
  /** The number of the last operation handled from the page now loaded; 0 if none. */
  handled: number
}

export class LayoutStore {
  private state = initialLayout()
  private readonly windows = new Map<number, LayoutWindow>()

  get(): LayoutState {
    return this.state
  }

  /** From now on the window is told of every change. */
  addWindow(id: number, send: SendLayout): void {
    this.windows.set(id, { send, handled: 0 })
  }

  /** The window has a new page, which numbers its operations from the start (RWB-29). */
  pageLoaded(id: number): void {
    const window = this.windows.get(id)
    if (window) window.handled = 0
  }

  removeWindow(id: number): void {
    this.windows.delete(id)
  }

  /**
   * Handles an operation that a window sent; `envelope` and `seq` are not trusted. The window is
   * told also when the operation is refused or changes nothing, as it otherwise stays pending there
   * (RWB-27). Without a valid number it cannot be acknowledged, so it is dropped.
   */
  apply(windowId: number, envelope: unknown, seq: unknown): void {
    if (typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 1) {
      console.error('Dropped a layout operation without a valid sequence number.')
      return
    }
    const sender = this.windows.get(windowId)
    if (sender) sender.handled = seq

    // `apply` checks the envelope itself.
    this.applyAndTell(envelope as Envelope, sender)
  }

  /**
   * Applies an operation that starts in the backend and answers its result, with the id of an added
   * node (RWB-33). The windows are told of a change only, and it acknowledges none of their own
   * operations (RWB-27, RWB-28).
   */
  applyFromBackend(envelope: Envelope): ApplyResult {
    return this.applyAndTell(envelope)
  }

  /** Tells every window of a change, and `sender` also when there is none. */
  private applyAndTell(envelope: Envelope, sender?: LayoutWindow): ApplyResult {
    const result = apply(this.state, envelope, ownerContext)
    const changed = result.ok && result.state !== this.state
    if (changed) this.state = result.state

    for (const window of this.windows.values()) {
      if (changed || window === sender) window.send(this.state, window.handled)
    }
    return result
  }
}
