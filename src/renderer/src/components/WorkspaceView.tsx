import type { JSX } from 'react'
import type { Workspace } from '../../../shared/workspace'
import './WorkspaceView.css'
import { Workbench } from './Workbench'

export type WorkspaceViewProps = {
  workspace: Workspace
}

// The open-workspace surface: the workspace's name above the workbench (RWB-1), whose content is
// placeholder; project tabs (RPJ-1) are the Projects feature's concern. Its presence
// (data-testid="workspace-view") is the observable "a workspace is open" state.
export function WorkspaceView({ workspace }: WorkspaceViewProps): JSX.Element {
  return (
    <section className="workspace-view" data-testid="workspace-view">
      <h1 className="workspace-view__name">{workspace.name}</h1>
      <Workbench />
    </section>
  )
}

export default WorkspaceView
