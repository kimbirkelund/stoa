import type { PluginBridge } from './pluginIpc'
import type { Workspace } from './workspace'

/** A stored workspace, as the launcher lists it. */
export interface WorkspaceEntry {
  name: string
  /** Whether another process has it open (RWL-5). */
  open: boolean
}

// The API the preload bridge exposes to the renderer as `window.stoa`. Keeping
// it in shared lets preload (provider) and renderer (consumer) agree on one
// contract. Type-only — no runtime import crosses the boundary here.
export interface StoaApi {
  /**
   * The workspace that this process holds, which every window shows (RWS-11): at
   * startup the one named on the command line (RWS-1). Null if there is none.
   */
  initialWorkspace(): Promise<Workspace | null>
  /** The persisted workspaces (RWS-3). */
  listWorkspaces(): Promise<WorkspaceEntry[]>
  /**
   * Create and open a new, empty workspace (RWL-2); rejects on invalid/duplicate.
   * Null if another process holds it: its window is shown and this process quits.
   */
  createWorkspace(name: string): Promise<Workspace | null>
  /**
   * Open an existing workspace by name (RWL-1); rejects if unopenable (RWS-4).
   * Null if another process holds it: its window is shown and this process quits (RWS-7).
   */
  openWorkspace(name: string): Promise<Workspace | null>
  /** Connects the renderer half of each plugin to its main half (RPL-*). */
  plugins: PluginBridge
}

// IPC channel names, shared so main and preload can't drift.
export const WORKSPACE_CHANNELS = {
  initial: 'workspaces:initial',
  list: 'workspaces:list',
  create: 'workspaces:create',
  open: 'workspaces:open'
} as const
