import type { JSX } from 'react'
import type { LayoutApi } from '../../../shared/api'
import type { Workspace } from '../../../shared/workspace'
import './WorkspaceView.css'
import type { SectionType } from '@stoa/plugin-api/renderer'
import { Workbench } from './Workbench'

export type WorkspaceViewProps = {
  workspace: Workspace
  /** The owner of the workspace's layout (RWB-22). */
  layoutSource: LayoutApi
  /** The section types the workbench offers (RWB-14). */
  sectionTypes: readonly SectionType[]
}

// The open-workspace surface: the workspace's name above the workbench (RWB-1), whose tabs are
// placeholders; project tabs (RPJ-1) are the Projects feature's concern. Its presence
// (data-testid="workspace-view") is the observable "a workspace is open" state.
export function WorkspaceView({
  workspace,
  layoutSource,
  sectionTypes
}: WorkspaceViewProps): JSX.Element {
  return (
    <section className="workspace-view" data-testid="workspace-view">
      <h1 className="workspace-view__name">{workspace.name}</h1>
      <Workbench layoutSource={layoutSource} sectionTypes={sectionTypes} />
    </section>
  )
}

export default WorkspaceView
