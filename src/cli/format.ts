// What the command-line client writes, and the code it exits with (RCL-5 to RCL-8). Pure;
// unit-tested in format.test.ts.
import type { CommandDef } from '../shared/commands'
import { ControlError } from '../shared/controlProtocol'
import type { CommandName } from './args'
import { CliError } from './errors'

/** A stored workspace, as `workspaces list` gives it (RCL-16). */
export interface WorkspaceEntry {
  name: string
  state: 'closed' | 'open' | 'unresponsive'
  /** The process that holds the workspace; only when it is open. */
  pid?: number
}

/** What a command of the client gives when it succeeds. */
export type CommandResult =
  | { command: 'workspaces list'; value: readonly WorkspaceEntry[] }
  | {
      command: Extract<CommandName, `workspaces ${'create' | 'open' | 'close'}`>
      value: WorkspaceEntry
    }
  | { command: 'commands list'; value: readonly CommandDef[] }
  | { command: 'run'; value: unknown }

/** All that one call of the client leaves behind. */
export interface Output {
  stdout: string
  stderr: string
  exitCode: number
}

export function formatResult(result: CommandResult, json: boolean): Output {
  const text = json ? JSON.stringify(result.value ?? null) : describeResult(result)
  return { stdout: text === '' ? '' : `${text}\n`, stderr: '', exitCode: 0 }
}

/** The output for anything that a command threw. */
export function formatError(error: unknown, json: boolean): Output {
  // An error without a code of its own gets the endpoint's general one (RCL-33).
  const code: string =
    error instanceof CliError || error instanceof ControlError ? error.code : 'command-failed'
  const message = error instanceof Error ? error.message : String(error)
  return {
    stdout: json ? `${JSON.stringify({ error: { code, message } })}\n` : '',
    stderr: `${code}: ${message}\n`,
    exitCode: exitCodeOf(code)
  }
}

function exitCodeOf(code: string): number {
  switch (code) {
    case 'usage':
      return 2
    case 'not-open':
      return 3
    case 'unknown-workspace':
      return 4
    default:
      return 1
  }
}

function describeResult(result: CommandResult): string {
  switch (result.command) {
    case 'workspaces list':
      return describeWorkspaces(result.value) || 'There are no workspaces.'
    case 'workspaces create':
    case 'workspaces open':
    case 'workspaces close':
      return describeWorkspaces([result.value])
    case 'commands list':
      return result.value.map(describeCommand).join('\n') || 'There are no commands.'
    case 'run':
      return describeAnswer(result.value)
  }
}

function describeWorkspaces(entries: readonly WorkspaceEntry[]): string {
  const width = Math.max(...entries.map(({ name }) => name.length))
  return entries
    .map(({ name, state, pid }) => {
      const process = pid === undefined ? '' : ` (process ${pid})`
      return `${name.padEnd(width)}  ${state}${process}`
    })
    .join('\n')
}

function describeCommand({ id, description, nodeTypes, params }: CommandDef): string {
  return [
    nodeTypes.length === 0 ? id : `${id} (node: ${nodeTypes.join(', ')})`,
    `  ${description}`,
    ...params.map((param) => {
      const optional = param.required ? '' : ' (optional)'
      return `  --${param.name} <${param.type}>${optional}  ${param.description}`
    })
  ].join('\n')
}

function describeAnswer(value: unknown): string {
  if (value === null || value === undefined) return ''
  return typeof value === 'string' ? value : JSON.stringify(value, null, 2)
}
