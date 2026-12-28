import { useEffect, useState, type JSX } from 'react'
import '@stoa/plugin-api/theme.css'
import { WorkspaceLauncher } from './components/WorkspaceLauncher'
import { WorkspaceView } from './components/WorkspaceView'
import { loadPlugins } from './pluginLoader'
import { pluginPage } from './plugins/pluginPage'
import type { SectionType } from '@stoa/plugin-api/renderer'
import type { Workspace } from '../../shared/workspace'

// Once for the page, not for each time the component mounts.
const loadingPlugins = loadPlugins(window.stoa.plugins, pluginPage)

// The `shell-ready` marker is the observable signal that the shell has reached
// a ready state (RSH-1). It is present once React has mounted this component.
//
// Startup with no workspace shows the launcher (RWS-2); selecting or creating a
// workspace opens it (RWL-1/RWL-2) and swaps in the workspace view. Storage and
// opening live behind window.stoa (the preload bridge); the renderer never
// touches Node/IPC directly.
export default function App(): JSX.Element {
  const [workspaces, setWorkspaces] = useState<string[]>([])
  const [open, setOpen] = useState<Workspace | null>(null)
  // Null until the plugins are loaded: the workbench needs every section type from the start.
  const [sectionTypes, setSectionTypes] = useState<SectionType[] | null>(null)

  useEffect(() => {
    void loadingPlugins.then(setSectionTypes)
  }, [])

  useEffect(() => {
    void (async () => {
      // RWS-1: a workspace named on the command line opens directly; otherwise
      // (RWS-2) present the launcher over the persisted workspaces.
      const initial = await window.stoa.initialWorkspace().catch(() => null)
      if (initial) {
        setOpen(initial)
        return
      }
      await window.stoa.listWorkspaces().then(setWorkspaces, () => setWorkspaces([]))
    })()
  }, [])

  async function handleCreate(name: string): Promise<void> {
    setOpen(await window.stoa.createWorkspace(name))
  }

  async function handleSelect(name: string): Promise<void> {
    try {
      setOpen(await window.stoa.openWorkspace(name))
    } catch {
      // RWS-4: unopenable workspace — stay on the launcher. Refresh the list in
      // case the entry should no longer appear.
      void window.stoa.listWorkspaces().then(setWorkspaces, () => setWorkspaces([]))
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
        sectionTypes && <WorkspaceView workspace={open} sectionTypes={sectionTypes} />
      ) : (
        <WorkspaceLauncher
          workspaces={workspaces}
          onSelect={(name) => void handleSelect(name)}
          onCreate={(name) => void handleCreate(name)}
        />
      )}
    </main>
  )
}
