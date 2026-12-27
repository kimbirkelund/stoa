import { useLayoutEffect, useRef, useSyncExternalStore, type JSX } from 'react'
import '@xterm/xterm/css/xterm.css'
import './terminal-theme.css'
import './TerminalSection.css'
import type { TerminalSession } from './session'
import { onThemeChange, readTerminalTheme } from './theme'

export type TerminalSectionProps = {
  /** The process and its screen. The owner disposes it; this component only shows it. */
  session: TerminalSession
  onRemove: () => void
}

function statusText({ status, commandLine }: TerminalSession): string {
  switch (status.kind) {
    case 'running':
      return commandLine
    case 'exited':
      return `Exited (code ${status.code})`
    case 'failed':
      return status.message
  }
}

// A terminal section: a bar with the status (RTM-23, RTM-24, RTM-25) above the session's screen. The
// view must not carry data-normal-mode, or the tab control takes keys from the terminal (RTM-17).
export function TerminalSection({ session, onRemove }: TerminalSectionProps): JSX.Element {
  const status = useSyncExternalStore(session.onStatus, () => session.status)
  const viewRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const view = viewRef.current
    if (!view) return
    // The view can be out of the page while this is mounted, also at first. There the terminal cannot be
    // opened, and has no theme or size to take; the observer reports when the view is back.
    let attached = false
    let themed = false
    const update = (): void => {
      if (!view.isConnected) return
      if (!themed) session.setTheme(readTerminalTheme(view))
      themed = true
      if (!attached) session.attach(view)
      attached = true
      session.fit()
    }
    update()
    const resizes = new ResizeObserver(update)
    resizes.observe(view)
    const stopThemeChanges = onThemeChange(() => {
      themed = false
      update()
    })
    return () => {
      stopThemeChanges()
      resizes.disconnect()
      session.detach()
    }
  }, [session])

  return (
    <div className="terminal-section">
      <div className="terminal-section__bar">
        <span className="terminal-section__status" role="status" data-kind={status.kind}>
          {statusText(session)}
        </span>
        <button type="button" className="terminal-section__button" onClick={onRemove}>
          Remove section
        </button>
      </div>
      <div ref={viewRef} className="terminal-section__view" />
    </div>
  )
}

export default TerminalSection
