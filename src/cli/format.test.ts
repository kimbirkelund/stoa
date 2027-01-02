import { describe, it, expect } from 'vitest'
import type { CommandDef } from '../shared/commands'
import { ControlError, type ControlErrorCode } from '../shared/controlProtocol'
import { CliError, type ClientErrorCode } from './errors'
import { formatError, formatResult, type CommandResult, type WorkspaceEntry } from './format'

const home: WorkspaceEntry = { name: 'home', state: 'closed' }
const work: WorkspaceEntry = { name: 'work', state: 'open', pid: 4711 }
const stuck: WorkspaceEntry = { name: 'a-long-name', state: 'unresponsive' }

const add: CommandDef = {
  id: 'sections.add',
  description: 'Add a section.',
  scope: 'node',
  nodeTypes: ['sections', 'other'],
  params: [
    { name: 'type', type: 'string', required: true, description: 'The type.' },
    { name: 'width', type: 'number', required: false, description: 'The width.' }
  ],
  runsIn: 'backend'
}
const close: CommandDef = {
  id: 'workspace.close',
  description: 'Close the workspace.',
  scope: 'workspace',
  nodeTypes: [],
  params: [],
  runsIn: 'backend'
}

describe('formatResult with --json (RCL-5)', () => {
  it.each<[CommandResult, unknown]>([
    [{ command: 'workspaces list', value: [] }, []],
    [{ command: 'workspaces list', value: [home, work, stuck] }, [home, work, stuck]],
    // RCL-27
    [{ command: 'workspaces create', value: home }, home],
    [{ command: 'workspaces open', value: work }, work],
    [{ command: 'workspaces close', value: home }, home],
    [{ command: 'commands list', value: [add, close] }, [add, close]],
    [
      { command: 'run', value: { changed: true, created: 'x' } },
      { changed: true, created: 'x' }
    ],
    [{ command: 'run', value: 'a\nb' }, 'a\nb'],
    [{ command: 'run', value: null }, null],
    [{ command: 'run', value: undefined }, null]
  ])('writes the value of %j as one line', (result, value) => {
    const { stdout, stderr, exitCode } = formatResult(result, true)
    expect(JSON.parse(stdout)).toEqual(value)
    expect(stdout.indexOf('\n')).toBe(stdout.length - 1)
    expect(stderr).toBe('')
    expect(exitCode).toBe(0)
  })

  it('leaves out the process id of a workspace that is not open', () => {
    const value = [{ ...home, pid: undefined }]
    expect(formatResult({ command: 'workspaces list', value }, true).stdout).toBe(
      '[{"name":"home","state":"closed"}]\n'
    )
  })
})

describe('formatResult without --json (RCL-6)', () => {
  it.each<[string, CommandResult, string]>([
    ['no workspaces', { command: 'workspaces list', value: [] }, 'There are no workspaces.\n'],
    [
      'workspaces',
      { command: 'workspaces list', value: [home, work, stuck] },
      'home         closed\nwork         open (process 4711)\na-long-name  unresponsive\n'
    ],
    ['a created workspace', { command: 'workspaces create', value: home }, 'home  closed\n'],
    [
      'an opened workspace',
      { command: 'workspaces open', value: work },
      'work  open (process 4711)\n'
    ],
    ['a closed workspace', { command: 'workspaces close', value: home }, 'home  closed\n'],
    ['no commands', { command: 'commands list', value: [] }, 'There are no commands.\n'],
    [
      'commands',
      { command: 'commands list', value: [add, close] },
      [
        'sections.add (node: sections, other)',
        '  Add a section.',
        '  --type <string>  The type.',
        '  --width <number> (optional)  The width.',
        'workspace.close',
        '  Close the workspace.',
        ''
      ].join('\n')
    ],
    ['no answer', { command: 'run', value: null }, ''],
    ['a text', { command: 'run', value: 'Notes' }, 'Notes\n'],
    ['a number', { command: 'run', value: 0 }, '0\n'],
    ['an object', { command: 'run', value: { changed: true } }, '{\n  "changed": true\n}\n']
  ])('writes %s', (_case, result, stdout) => {
    expect(formatResult(result, false)).toEqual({ stdout, stderr: '', exitCode: 0 })
  })
})

describe('formatError', () => {
  const error = new CliError('not-open', 'The workspace "work" is not open.')

  it('writes the error as the JSON value, and a message for a person (RCL-5, RCL-7)', () => {
    const { stdout, stderr } = formatError(error, true)
    expect(JSON.parse(stdout)).toEqual({
      error: { code: 'not-open', message: 'The workspace "work" is not open.' }
    })
    expect(stdout.indexOf('\n')).toBe(stdout.length - 1)
    expect(stderr).toBe('not-open: The workspace "work" is not open.\n')
  })

  it('writes only the message for a person without --json (RCL-7)', () => {
    expect(formatError(error, false)).toEqual({
      stdout: '',
      stderr: 'not-open: The workspace "work" is not open.\n',
      exitCode: 3
    })
  })

  // RCL-8, RCL-9
  const clientCodes: Record<ClientErrorCode, number> = {
    usage: 2,
    'not-open': 3,
    'unknown-workspace': 4,
    'invalid-name': 1,
    'name-taken': 1,
    'start-failed': 1,
    unresponsive: 1
  }
  it.each(Object.entries(clientCodes))('exits for %s with %i', (code, exitCode) => {
    expect(formatError(new CliError(code as ClientErrorCode, 'x'), true).exitCode).toBe(exitCode)
  })

  it.each(['refused', 'timeout', 'command-failed', 'toString'])(
    'keeps the code %s of the endpoint, and exits with 1 (RCL-10)',
    (code) => {
      const { stdout, exitCode } = formatError(
        new ControlError(code as ControlErrorCode, 'x'),
        true
      )
      expect(JSON.parse(stdout)).toEqual({ error: { code, message: 'x' } })
      expect(exitCode).toBe(1)
    }
  )

  it.each([
    ['an error', new Error('EACCES: permission denied'), 'EACCES: permission denied'],
    ['something else', 'broken', 'broken']
  ])('reports %s without a code as command-failed (RCL-33)', (_case, failure, message) => {
    const { stdout, exitCode } = formatError(failure, true)
    expect(JSON.parse(stdout)).toEqual({ error: { code: 'command-failed', message } })
    expect(exitCode).toBe(1)
  })

  it('does not take the code of a system error for one of its own (RCL-9)', () => {
    const failure = Object.assign(new Error('x'), { code: 'EACCES' })
    expect(JSON.parse(formatError(failure, true).stdout)).toMatchObject({
      error: { code: 'command-failed' }
    })
  })
})
