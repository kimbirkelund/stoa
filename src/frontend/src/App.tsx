import { useCallback, useEffect, useRef, useState, type JSX } from 'react'
import '@stoa/plugin-api/theme.css'
import { WorkspaceLauncher } from './components/WorkspaceLauncher'
import { WorkspaceView } from './components/WorkspaceView'
import { loadPlugins } from './pluginLoader'
import { pluginPage } from './plugins/pluginPage'
import type { SectionType } from '@stoa/plugin-api/frontend'
import type { WorkspaceEntry } from '../../shared/api'
import type { Workspace } from '../../shared/workspace'

// Once for the page, not for each time the component mounts.
const loadingPlugins = loadPlugins(window.stoa.plugins, pluginPage)

// The `shell-ready` marker is the observable signal that the shell has reached
// a ready state (RSH-1). It is present once React has mounted this component.
//
// Startup with no workspace shows the launcher (RWS-2); selecting or creating a
// workspace opens it (RWL-1/RWL-2) and swaps in the workspace view. Storage and
// opening live behind window.stoa (the preload bridge); the frontend never
// touches Node/IPC directly.
export default function App(): JSX.Element {
  const [workspaces, setWorkspaces] = useState<WorkspaceEntry[]>([])
  const [open, setOpen] = useState<Workspace | null>(null)
  // Null until the plugins are loaded: the workbench needs every section type from the start.
  const [sectionTypes, setSectionTypes] = useState<SectionType[] | null>(null)

  useEffect(() => {
    void loadingPlugins.then(setSectionTypes)
  }, [])

  // Requests for the list can overtake each other; only the answer to the last one counts.
  const lastRequest = useRef(0)
  const refreshList = useCallback(async () => {
    const request = ++lastRequest.current
    const list = await window.stoa.listWorkspaces().catch(() => [])
    if (request === lastRequest.current) setWorkspaces(list)
  }, [])

  // RWL-7
  useEffect(() => {
    if (open) return
    const onFocus = (): void => void refreshList()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [open, refreshList])

  useEffect(() => {
    void (async () => {
      // RWS-1: a workspace that the process holds, such as one named on the command
      // line, opens directly (RWS-11); otherwise
      // (RWS-2) present the launcher over the persisted workspaces.
      const initial = await window.stoa.initialWorkspace().catch(() => null)
      if (initial) {
        setOpen(initial)
        return
      }
      await refreshList()
    })()
  }, [refreshList])

  async function show(opening: Promise<Workspace | null>): Promise<void> {
    try {
      // Null if another process shows the workspace: the launcher stays until the app has quit.
      setOpen(await opening)
    } catch {
      // RWS-4: unopenable workspace — stay on the launcher. Refresh the list in
      // case the entry should no longer appear.
      await refreshList()
    }
  }

  return (
    <main
      data-testid="shell-ready"
      style={{
        background: 'var(--color-bg)',
        color: 'var(--color-text)',
        display: 'grid',
        // An open workspace fills exactly the window: the workbench needs a definite height. The
        // launcher is centred and may grow past the window.
        ...(open
          ? { height: '100vh', gridTemplate: 'minmax(0, 1fr) / minmax(0, 1fr)' }
          : { minHeight: '100vh', placeItems: 'center' })
      }}
    >
      {open ? (
        sectionTypes && (
          <WorkspaceView
            workspace={open}
            layoutSource={window.stoa.layout}
            commandSource={window.stoa.commands}
            sectionTypes={sectionTypes}
          />
        )
      ) : (
        <WorkspaceLauncher
          workspaces={workspaces}
          onSelect={(name) => void show(window.stoa.openWorkspace(name))}
          onCreate={(name) => void show(window.stoa.createWorkspace(name))}
        />
      )}
    </main>
  )
}
