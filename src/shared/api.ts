import type { ControlResponse } from './controlProtocol'
import type { Envelope, LayoutState } from './layout'
import type { Args } from './params'
import type { PluginBridge } from './pluginIpc'
import type { Workspace } from './workspace'

/** A stored workspace, as the launcher lists it. */
export interface WorkspaceEntry {
  name: string
  /** Whether another process has it open (RWL-5). */
  open: boolean
}

/** The layout as the backend, its owner, offers it to a window (RWB-22). */
export interface LayoutApi {
  /**
   * The layout as it is now. To miss no change, subscribe first, and ignore the answer if a change
   * has come by then: that one is at least as new.
   */
  get(): Promise<LayoutState>
  /**
   * Sends an operation and returns its sequence number: 1 for the first after the page was loaded,
   * then one higher each time. Each is acknowledged to the listeners, also when refused (RWB-26).
   * That can happen before `apply` returns, as with a source in memory: a number that is not above
   * the last acknowledged one is already acknowledged, and its operation is not pending.
   */
  apply(envelope: Envelope): number
  /**
   * Calls `listener` on every change (RWB-28) and acknowledgement, with the layout and the sequence
   * number of the last operation of this page that was handled, 0 if none (RWB-27). Returns a
   * function that ends it.
   */
  subscribe(listener: (state: LayoutState, seq: number) => void): () => void
}

/** A window-only command that the backend asks the window to carry out (RCM-21). */
export interface WindowCommandRequest {
  /** Tells which request an answer belongs to. */
  id: number
  /** The id of the command. */
  command: string
  /** The id of the node to act on. */
  node: string
  args: Args
}

/** The window-only commands, as the backend asks a window for them. */
export interface CommandsApi {
  /**
   * Calls `listener` for every command to carry out; each is to be answered. Returns a function that
   * ends it.
   */
  subscribe(listener: (request: WindowCommandRequest) => void): () => void
  /** Tells the backend that this page now carries out commands, until it is loaded again (RCE-30). */
  listening(): void
  /** Answers the request with the same id. */
  answer(response: ControlResponse): void
}

// The API the preload bridge exposes to the frontend as `window.stoa`. Keeping
// it in shared lets preload (provider) and frontend (consumer) agree on one
// contract. Type-only — no runtime import crosses the boundary here.
export interface StoaApi {
  /**
   * The workspace that this process holds, which the window shows (RWS-11): at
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
  /** The layout of the workspace, which the backend owns (RWB-22). */
  layout: LayoutApi
  /** The commands that run in the window (RCM-21). */
  commands: CommandsApi
  /** Connects the frontend of each plugin to its backend (RPL-*). */
  plugins: PluginBridge
}

// IPC channel names, shared so the backend and preload can't drift.
export const WORKSPACE_CHANNELS = {
  initial: 'workspaces:initial',
  list: 'workspaces:list',
  create: 'workspaces:create',
  open: 'workspaces:open'
} as const

export const LAYOUT_CHANNELS = {
  get: 'layout:get',
  apply: 'layout:apply',
  changed: 'layout:changed'
} as const

export const COMMAND_CHANNELS = {
  run: 'commands:run',
  listening: 'commands:listening',
  result: 'commands:result'
} as const
