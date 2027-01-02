import type { WorkspaceEntry } from '../shared/api'
import type { CommandDef } from '../shared/commands'
import { ControlError } from '../shared/controlProtocol'
import type { Workspace } from '../shared/workspace'
import type { CommandRegistry } from './commands/registry'
import { claim, findHolder, type ControlServer } from './controlServer'
import type { QuitTask } from './quitHold'
import {
  createWorkspace,
  listWorkspaceNames,
  readWorkspace,
  resolveNewWorkspaceName,
  resolveWorkspaceName
} from './workspaces'

/** What the workspace of the process needs from the app. */
export interface WorkspaceHost {
  /** The address of the endpoint of the workspace stored as `name`; rejects if it has none. */
  endpointOf(name: string): Promise<string>
  /** Resolves once windows can be opened. */
  readonly windowsReady: Promise<void>
  /** Brings the window to the front. */
  showWindow(): void
  /** Whether the workbench in the window listens for commands (RCE-30). */
  isReady(): boolean
  /** Whether the app is on its way out. */
  isQuitting(): boolean
  quit(): void
}

const workspaceCommand = (id: string, description: string): CommandDef => ({
  id,
  description,
  scope: 'workspace',
  nodeTypes: [],
  params: [],
  runsIn: 'backend'
})

// The one workspace that this process holds, or none (RWS-5). The process holds it
// from when it has claimed the endpoint until it quits. Whoever opens a workspace that
// another process holds makes that process show its window, and quits this one (RWS-7).
export class WorkspaceHolder implements QuitTask {
  private claimed: { name: string; server: ControlServer } | undefined
  private workspace: Workspace | undefined
  private ended = false
  /** Settles when the last open or create has; there is only one at a time. */
  private last: Promise<unknown> = Promise.resolve()

  /** Registers the commands that act on the process (RCM-14); the endpoint serves all of `registry`. */
  constructor(
    private readonly host: WorkspaceHost,
    private readonly registry: CommandRegistry
  ) {
    registry.register(
      workspaceCommand('window.focus', 'Bring the window of the workspace to the front.'),
      () => this.focusWindow()
    )
    registry.register(
      workspaceCommand('workspace.close', 'Close the workspace, which quits its process.'),
      // RCE-17: the answer is sent before the next turn of the event loop.
      () => void setImmediate(() => this.host.quit())
    )
  }

  /**
   * Opens the workspace named at startup, if any (RWS-1). False if another process shows it, so that
   * this one quits. If it cannot be opened, the app goes on as if none was named (RWS-4).
   */
  async start(name: string | null): Promise<boolean> {
    if (name === null) return true
    try {
      return (await this.open(name)) !== null
    } catch (err) {
      console.error(`Could not open the workspace "${name}".`, err)
      return true
    }
  }

  /** The stored name of the workspace that this process holds now, if any (RWS-5). */
  get heldName(): string | undefined {
    return this.claimed?.name
  }

  /** The workspace that the window shows (RWS-11), also while it is still being opened. */
  async current(): Promise<Workspace | null> {
    await this.last
    return this.workspace ?? null
  }

  /**
   * Opens a stored workspace (RWL-1). Null if another process shows it, so that this one quits;
   * rejects if it cannot be opened.
   */
  open(name: string): Promise<Workspace | null> {
    return this.oneAtATime(async () => {
      if (this.workspace) return this.sameOrThrow(this.workspace, name)
      const stored = await resolveWorkspaceName(name)
      return await this.hold(stored, () => readWorkspace(stored))
    })
  }

  /** Creates a workspace and opens it (RWL-2), claiming it before it is written (RWL-8). */
  create(name: string): Promise<Workspace | null> {
    return this.oneAtATime(async () => {
      if (this.workspace) throw alreadyHolds(this.workspace)
      const stored = await resolveNewWorkspaceName(name)
      // This checks the name again: another process can have created it before the claim.
      return await this.hold(stored, () => createWorkspace(stored))
    })
  }

  /** The stored workspaces, and which of them other processes have open (RWL-5). */
  async list(): Promise<WorkspaceEntry[]> {
    const names = await listWorkspaceNames()
    return await Promise.all(
      names.map(async (name) => ({ name, open: await this.isOpenElsewhere(name) }))
    )
  }

  get isDone(): boolean {
    return this.claimed === undefined
  }

  /** Lets the endpoint go (RCE-9); after this no workspace can be opened. */
  async end(): Promise<void> {
    this.ended = true
    await this.release()
  }

  private oneAtATime<T>(action: () => Promise<T>): Promise<T> {
    const result = this.last.then(action)
    this.last = result.catch(() => {})
    return result
  }

  private async hold(name: string, load: () => Promise<Workspace>): Promise<Workspace | null> {
    const address = await this.host.endpointOf(name)
    const claimed = await claim(address, {
      workspace: name,
      commands: this.registry,
      isReady: () => this.host.isReady()
    })
    if (claimed.status === 'unresponsive') {
      throw new Error(`The process that has the workspace "${name}" open does not answer.`)
    }
    if (claimed.status === 'held') {
      try {
        // RWS-12: this rejects if the window is not shown, and then this process stays.
        await claimed.holder.request('window.focus')
      } finally {
        claimed.holder.close()
      }
      this.host.quit()
      return null
    }

    this.claimed = { name, server: claimed.server }
    try {
      const workspace = await load()
      if (this.ended) throw new Error('The app is quitting.')
      this.workspace = workspace
      return workspace
    } catch (err) {
      // RWS-13
      await this.release()
      throw err
    }
  }

  private async release(): Promise<void> {
    await this.claimed?.server.close()
    this.claimed = undefined
  }

  private async focusWindow(): Promise<void> {
    this.refuseIfQuitting()
    await this.host.windowsReady
    this.refuseIfQuitting()
    this.host.showWindow()
  }

  // RCE-21
  private refuseIfQuitting(): void {
    if (this.host.isQuitting()) throw new ControlError('quitting', 'The app is quitting.')
  }

  private sameOrThrow(held: Workspace, name: string): Workspace {
    if (isSame(held.name, name)) return held
    throw alreadyHolds(held)
  }

  private async isOpenElsewhere(name: string): Promise<boolean> {
    if (this.claimed && isSame(this.claimed.name, name)) return false
    try {
      const holder = await findHolder(await this.host.endpointOf(name))
      if (holder === undefined || holder === 'unresponsive') return false
      holder.close()
      return true
    } catch {
      // Without a usable endpoint no process can have it open.
      return false
    }
  }
}

// RWS-14: names that differ only in casing share an endpoint.
function isSame(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase()
}

function alreadyHolds({ name }: Workspace): Error {
  return new Error(`This process already has the workspace "${name}" open.`)
}
