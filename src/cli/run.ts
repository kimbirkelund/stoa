// What the command-line client does for each command (docs/features/cli/requirements.md).
import { setTimeout as delay } from 'node:timers/promises'
import { ControlClient, PING_LIMIT_MS, REQUEST_LIMIT_MS } from '../backend/controlClient'
import { findHolder } from '../backend/controlServer'
import { createWorkspace, listWorkspaceNames } from '../backend/workspaces'
import type { CommandDef } from '../shared/commands'
import { ControlError, type PingResult } from '../shared/controlProtocol'
import type { Args } from '../shared/params'
import { findStoredName, isValidWorkspaceName, validateNewWorkspaceName } from '../shared/workspace'
import { convertFlags, type Invocation } from './args'
import { CliError } from './errors'
import type { CommandResult, WorkspaceEntry } from './format'
import type { OpenInvocation } from './startApp'

/** What the client needs from the system. */
export interface ClientHost {
  /** The address of the endpoint of the workspace stored as `name`; rejects if it has none. */
  endpointOf(name: string): Promise<string>
  /** Starts an app that opens the workspace stored as `name`, and does not wait for it. */
  startApp(name: string, invocation: OpenInvocation): Promise<void>
}

export interface Limits {
  /** For a workspace to become ready for commands (RCL-20, RCL-21). */
  readyMs: number
  /** For the endpoint to go after `workspace.close` (RCL-26). */
  goneMs: number
  /** For the answer to `commands.run`: longer than the endpoint's own limit (RCL-32). */
  runMs: number
  /** For the answer to any other request (RCL-32). */
  requestMs: number
  /** Between two looks at an endpoint. */
  pollMs: number
}

export const LIMITS: Limits = {
  readyMs: 30_000,
  goneMs: 10_000,
  runMs: 10_000,
  requestMs: REQUEST_LIMIT_MS,
  pollMs: 50
}

/** Carries the invocation out. Throws a `CliError`, or what the endpoint or the system fails with. */
export async function runInvocation(
  invocation: Invocation,
  host: ClientHost,
  limits: Limits = LIMITS
): Promise<CommandResult> {
  const { command } = invocation
  switch (command) {
    case 'workspaces list': {
      const names = await listWorkspaceNames()
      return { command, value: await Promise.all(names.map((name) => entryOf(name, host))) }
    }
    case 'workspaces create':
      return { command, value: await entryOf(await create(invocation.name), host) }
    case 'workspaces open':
      return { command, value: await open(invocation, host, limits) }
    case 'workspaces close':
      return { command, value: await close(invocation.name, host, limits) }
    case 'commands list': {
      const { name, node } = invocation
      const value = await withHolder(name, host, (holder) => listCommands(holder, node, limits))
      return { command, value }
    }
    case 'run':
      return {
        command,
        value: await withHolder(invocation.name, host, (holder) =>
          runCommand(holder, invocation, limits)
        )
      }
  }
}

type Look =
  | { state: 'closed' | 'unresponsive' }
  /** The caller closes the client. */
  | { state: 'open'; holder: ControlClient; ping: PingResult }

/** Who holds the workspace now. Rejects if its endpoint cannot be used. */
async function look(address: string): Promise<Look> {
  const holder = await findHolder(address)
  if (holder === undefined) return { state: 'closed' }
  if (holder === 'unresponsive') return { state: 'unresponsive' }
  try {
    const ping = (await holder.request('ping', {}, PING_LIMIT_MS)) as PingResult
    return { state: 'open', holder, ping }
  } catch {
    holder.close()
    // It answered a moment ago, so it is probably quitting.
    const next = await findHolder(address)
    if (next instanceof ControlClient) next.close()
    return { state: next === undefined ? 'closed' : 'unresponsive' }
  }
}

// RCL-16
async function entryOf(name: string, host: ClientHost): Promise<WorkspaceEntry> {
  let seen: Look
  try {
    seen = await look(await host.endpointOf(name))
  } catch {
    // Without a usable endpoint no process can have it open.
    return { name, state: 'closed' }
  }
  if (seen.state !== 'open') return { name, state: seen.state }
  seen.holder.close()
  return { name, state: 'open', pid: seen.ping.pid }
}

// RCL-12
function checkName(name: string): void {
  if (isValidWorkspaceName(name)) return
  throw new CliError(
    'invalid-name',
    `"${name}" is not a valid workspace name. It is a letter, then letters, digits, "-" or "_".`
  )
}

/** The name under which the workspace is stored (RCL-11). */
async function resolve(name: string): Promise<string> {
  checkName(name)
  const stored = findStoredName(name, await listWorkspaceNames())
  if (stored !== undefined) return stored
  throw new CliError(
    'unknown-workspace',
    `There is no workspace "${name}", or there are several that differ only in casing.`
  )
}

async function create(name: string): Promise<string> {
  // The check for a new name trims it, which the client does not (RCL-12).
  checkName(name)
  if (!validateNewWorkspaceName(name, await listWorkspaceNames()).ok) {
    throw new CliError('name-taken', `There is a workspace "${name}" already.`)
  }
  return (await createWorkspace(name)).name
}

async function open(
  invocation: OpenInvocation,
  host: ClientHost,
  limits: Limits
): Promise<WorkspaceEntry> {
  const name = await resolve(invocation.name)
  const address = await host.endpointOf(name)
  let seen = await look(address)
  if (seen.state === 'unresponsive') throw unresponsive(name)

  let started = false
  let deadline = performance.now() + limits.readyMs
  for (;;) {
    if (seen.state === 'open') {
      const { holder, ping } = seen
      try {
        if (ping.ready) {
          if (!started && !invocation.background) {
            await request(holder, name, 'window.focus', {}, limits.requestMs)
          }
          return { name, state: 'open', pid: ping.pid }
        }
      } finally {
        holder.close()
      }
    } else if (seen.state === 'closed' && !started) {
      // Also if a holder that was not ready has ended since.
      await host.startApp(name, invocation)
      started = true
      deadline = performance.now() + limits.readyMs
    }
    if (performance.now() > deadline) {
      throw started
        ? new CliError('start-failed', `The app did not open the workspace "${name}" in time.`)
        : unresponsive(name)
    }
    await delay(limits.pollMs)
    // An app that is busy starting may miss a ping, so from here on that is no failure.
    seen = await look(address)
  }
}

async function close(givenName: string, host: ClientHost, limits: Limits): Promise<WorkspaceEntry> {
  const { name, address } = await withHolder(givenName, host, async (held) => {
    await request(held.client, held.name, 'workspace.close', {}, limits.requestMs)
    return held
  })
  const deadline = performance.now() + limits.goneMs
  for (;;) {
    const holder = await findHolder(address)
    if (holder === undefined) return { name, state: 'closed' }
    if (holder !== 'unresponsive') holder.close()
    if (performance.now() > deadline) throw unresponsive(name)
    await delay(limits.pollMs)
  }
}

/** A connection to the process that holds a workspace. */
interface Holder {
  /** The stored name of the workspace. */
  name: string
  address: string
  client: ControlClient
}

/** Does something with the process that has the workspace open (RCL-14, RCL-15). */
async function withHolder<T>(
  givenName: string,
  host: ClientHost,
  action: (holder: Holder) => Promise<T>
): Promise<T> {
  const name = await resolve(givenName)
  const address = await host.endpointOf(name)
  const client = await findHolder(address)
  if (client === undefined) {
    throw new CliError('not-open', `The workspace "${name}" is not open.`)
  }
  if (client === 'unresponsive') throw unresponsive(name)
  try {
    return await action({ name, address, client })
  } finally {
    client.close()
  }
}

/** Sends a request. A dropped connection or a missed limit is `unresponsive` (RCL-15). */
async function request(
  client: ControlClient,
  workspace: string,
  command: string,
  args: Record<string, unknown>,
  limitMs: number
): Promise<unknown> {
  try {
    return await client.request(command, args, limitMs)
  } catch (error) {
    if (error instanceof ControlError) throw error
    throw unresponsive(workspace, error)
  }
}

function unresponsive(name: string, cause?: unknown): CliError {
  const reason = cause instanceof Error ? ` ${cause.message}` : ''
  return new CliError(
    'unresponsive',
    `The process that has the workspace "${name}" open did not respond in time.${reason}`
  )
}

async function listCommands(
  { client, name }: Holder,
  node: string | undefined,
  { requestMs }: Limits
): Promise<CommandDef[]> {
  const args = node === undefined ? {} : { node }
  return (await request(client, name, 'commands.list', args, requestMs)) as CommandDef[]
}

async function runCommand(
  holder: Holder,
  invocation: Extract<Invocation, { command: 'run' }>,
  limits: Limits
): Promise<unknown> {
  const { id, node } = invocation
  const args = await argsOf(holder, invocation, limits)
  const target = { command: id, ...(node === undefined ? {} : { node }), args }
  return await request(holder.client, holder.name, 'commands.run', target, limits.runMs)
}

/**
 * The arguments for the command (RCL-30). If the command cannot be run there, the flags are left as
 * they are, for the endpoint to answer with its own code (RCL-34).
 */
async function argsOf(
  holder: Holder,
  { id, node, flags }: Extract<Invocation, { command: 'run' }>,
  limits: Limits
): Promise<Args> {
  const asGiven = (): Args =>
    Object.fromEntries(flags.map(({ name, value }) => [name, value ?? true]))
  const isIt = (def: CommandDef): boolean => def.id === id

  const def = (await listCommands(holder, undefined, limits)).find(isIt)
  if (def === undefined) return asGiven()
  try {
    return convertFlags(def.params, flags)
  } catch (error) {
    // The endpoint checks the node before the arguments (RCM-13). This rejects for an unknown one.
    const fits = node === undefined || (await listCommands(holder, node, limits)).some(isIt)
    if (!fits) return asGiven()
    throw error
  }
}
