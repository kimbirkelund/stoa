import { describe, it, expect } from 'vitest'
import { clientCommandFromArgv } from '../backend/cli'
import type { ParamSpec } from '../shared/params'
import { convertFlags, parseArgs, wantsJson, type Invocation, type ParamFlag } from './args'

const usageError = (message = ''): unknown =>
  expect.objectContaining({ code: 'usage', message: expect.stringContaining(message) as string })

/** The error that `action` throws. */
function errorOf(action: () => unknown): unknown {
  try {
    action()
  } catch (error) {
    return error
  }
  throw new Error('Nothing was thrown.')
}

const words = (line: string): string[] => line.split(' ').filter((word) => word !== '')

const valid: [string, Invocation][] = [
  ['workspaces list', { command: 'workspaces list' }],
  ['workspaces create work', { command: 'workspaces create', name: 'work' }],
  [
    'workspaces open work',
    { command: 'workspaces open', name: 'work', background: false, appArgs: [] }
  ],
  ['workspaces close work', { command: 'workspaces close', name: 'work' }],
  ['commands list -w work', { command: 'commands list', name: 'work' }],
  [
    'commands list -w work --node tabs-1',
    { command: 'commands list', name: 'work', node: 'tabs-1' }
  ],
  ['run layout.get -w work', { command: 'run', id: 'layout.get', name: 'work', flags: [] }],
  [
    'run tabs.close -w work --node tabs-1',
    { command: 'run', id: 'tabs.close', name: 'work', node: 'tabs-1', flags: [] }
  ]
]

describe('parseArgs (RCL-3)', () => {
  it.each(valid)('parses "%s", also with --json', (line, invocation) => {
    expect(parseArgs(words(line))).toEqual(invocation)
    expect(parseArgs([...words(line), '--json'])).toEqual(invocation)
    expect(parseArgs(['--json', ...words(line)])).toEqual(invocation)
  })

  it.each(valid)('has in "%s" a command that the app refuses (RSH-4)', (line) => {
    const argv = words(line)
    expect(clientCommandFromArgv(['stoa', ...argv], true)).toBe(argv[0])
  })

  it('takes the options in any order', () => {
    expect(parseArgs(words('commands list --node tabs-1 --json -w work'))).toEqual({
      command: 'commands list',
      name: 'work',
      node: 'tabs-1'
    })
    expect(parseArgs(words('workspaces open --background work'))).toMatchObject({
      name: 'work',
      background: true
    })
  })

  // RCL-22
  it('keeps the position and the arguments of the app as given', () => {
    const line = 'workspaces open work --background --position=-0,20 -- --x --json -- -w y --x'
    expect(parseArgs(words(line))).toEqual({
      command: 'workspaces open',
      name: 'work',
      background: true,
      position: '--position=-0,20',
      appArgs: ['--x', '--json', '--', '-w', 'y', '--x']
    })
    expect(parseArgs(words('workspaces open work --'))).toMatchObject({ appArgs: [] })
  })

  it('leaves the check of a name to the one who looks it up (RCL-12)', () => {
    expect(parseArgs(['workspaces', 'create', ''])).toMatchObject({ name: '' })
    expect(parseArgs(['commands', 'list', '-w', 'a b'])).toMatchObject({ name: 'a b' })
  })
})

describe('parseArgs on wrong usage (RCL-4)', () => {
  it.each([
    ['', 'No command'],
    ['--json', 'No command'],
    ['-- workspaces list', 'No command'],
    ['workspaces', 'Unknown command "workspaces"'],
    ['workspaces delete work', 'Unknown command "workspaces delete"'],
    ['Workspaces list', 'Unknown command'],
    ['toString', 'Unknown command'],
    ['commands', 'Unknown command'],
    ['workspaces list work', '"work"'],
    ['workspaces list -w work', '"-w"'],
    ['workspaces list --json=true', '"--json=true"'],
    ['workspaces list --json --json', '"--json" is given more than once'],
    ['workspaces list --', '"--"'],
    ['workspaces create', '<name>'],
    ['workspaces create a b', '"b"'],
    ['workspaces create work --background', '"--background"'],
    ['workspaces open', '<name>'],
    ['workspaces open -- work', '<name>'],
    ['workspaces open -x', '"-x"'],
    ['workspaces open work --background=true', '"--background=true"'],
    ['workspaces open work --background --background', 'more than once'],
    ['workspaces open work --position=1,2 --position=3,4', 'more than once'],
    ['workspaces open work --position 1,2', '"--position"'],
    ['workspaces open work --position=left,top', '"--position=left,top"'],
    ['workspaces open work --node tabs-1', '"--node"'],
    ['workspaces close', '<name>'],
    ['workspaces close work --position=1,2', '"--position=1,2"'],
    ['commands list', '-w <name>'],
    ['commands list work', '"work"'],
    ['commands list -w', '"-w" needs a value'],
    ['commands list -w --json work', '"-w" needs a value'],
    ['commands list -w work --node', '"--node" needs a value'],
    ['commands list -w work --node=tabs-1', '"--node=tabs-1"'],
    ['commands list -w a -w b', 'more than once'],
    ['commands list -w work --type x', '"--type"'],
    ['run -w work', '<command-id>'],
    ['run layout.get', '-w <name>'],
    ['run layout.get -w work extra', '"extra"'],
    ['run layout.get -w work --title a extra', '"extra"'],
    ['run layout.get -w work -x', '"-x"'],
    ['run layout.get -w work --node a --node b', 'more than once'],
    ['run layout.get -w work --node=a', '"--node=a"'],
    ['run layout.get -w work --json=true', '"--json=true"'],
    ['run layout.get -w work -- --title a', '"--"']
  ])('refuses "%s", and tells why', (line, message) => {
    expect(errorOf(() => parseArgs(words(line)))).toEqual(usageError(message))
  })

  it('tells the form of the command, or every form if there is no command', () => {
    expect(errorOf(() => parseArgs(['workspaces', 'close']))).toEqual(
      usageError('workspaces close <name> [--json]')
    )
    const error = errorOf(() => parseArgs([]))
    expect(error).toEqual(usageError('workspaces list'))
    expect(error).toEqual(usageError('run <command-id> -w <name>'))
  })
})

describe('wantsJson (RCL-5)', () => {
  it.each([
    ['workspaces list --json', true],
    ['--json', true],
    ['no such command --json', true],
    ['commands list -w --json', true],
    ['workspaces list', false],
    ['run x -w work --title=--json', false],
    ['workspaces open work -- --json', false]
  ])('is for "%s" %s', (line, expected) => {
    expect(wantsJson(words(line))).toBe(expected)
  })
})

const params: ParamSpec[] = [
  { name: 'title', type: 'string', required: true, description: 'A title.' },
  { name: 'width', type: 'number', required: false, description: 'A width.' },
  { name: 'pinned', type: 'boolean', required: false, description: 'A state.' }
]

function flagsOf(...argv: string[]): readonly ParamFlag[] {
  const invocation = parseArgs(['run', 'x', '-w', 'work', ...argv])
  if (invocation.command !== 'run') throw new Error('This is not a run.')
  return invocation.flags
}

const convert = (...argv: string[]): unknown => convertFlags(params, flagsOf(...argv))

describe('convertFlags (RCL-30)', () => {
  it.each([
    [[], {}],
    [['--title', 'Notes'], { title: 'Notes' }],
    [['--title=Notes'], { title: 'Notes' }],
    [['--title', '600'], { title: '600' }],
    [['--title=a=b'], { title: 'a=b' }],
    [['--title=a\nb'], { title: 'a\nb' }],
    [['--title='], { title: '' }],
    [['--title', ''], { title: '' }],
    [['--title', '-x'], { title: '-x' }],
    [['--title=--json'], { title: '--json' }],
    [['--width', '600'], { width: 600 }],
    [['--width=600'], { width: 600 }],
    [['--width', '-1.5'], { width: -1.5 }],
    [['--pinned'], { pinned: true }],
    [['--pinned=true'], { pinned: true }],
    [['--pinned=false'], { pinned: false }],
    [['--pinned', '--width', '1', '--title', 'a'], { pinned: true, width: 1, title: 'a' }]
  ])('converts %j', (argv, args) => {
    expect(convert(...argv)).toStrictEqual(args)
  })

  it('keeps the options of the client out of the flags', () => {
    const argv = words('run x --pinned --json --title a --node n -w work --width 1')
    expect(parseArgs(argv)).toMatchObject({ name: 'work', node: 'n' })
    const invocation = parseArgs(argv) as Extract<Invocation, { command: 'run' }>
    expect(convertFlags(params, invocation.flags)).toEqual({ pinned: true, title: 'a', width: 1 })
  })
})

describe('convertFlags on a flag that does not fit (RCL-31)', () => {
  it.each([
    [['--other', 'a'], '"--other"'],
    [['--Title', 'a'], '"--Title"'],
    [['--toString', 'a'], '"--toString"'],
    [['--=a'], '"--"'],
    [['--title'], '"--title" needs a value'],
    [['--title', '--pinned'], '"--title" needs a value'],
    [['--title', '--json', 'a'], null],
    [['--width'], '"--width" needs a value'],
    [['--width='], '"--width"'],
    [['--width', ' '], '"--width"'],
    [['--width', 'wide'], '"--width"'],
    [['--width', '6px'], '"--width"'],
    [['--width', 'NaN'], '"--width"'],
    [['--width', 'Infinity'], '"--width"'],
    [['--width', '1e999'], '"--width"'],
    [['--pinned', 'false'], '"--pinned"'],
    [['--pinned='], '"--pinned"'],
    [['--pinned=yes'], '"--pinned"'],
    [['--title', 'a', '--title', 'b'], 'more than once']
  ])('refuses %j, and names it', (argv, message) => {
    expect(errorOf(() => convert(...argv))).toEqual(usageError(message ?? ''))
  })

  // RCL-34: the endpoint's code for a command that it does not have comes first.
  it.each([
    [['--other', 'a']],
    [['--title']],
    [['--pinned', 'false']],
    [['--title=a', '--title=b']]
  ])('leaves %j to the conversion, as parsing does not know the command', (argv) => {
    expect(() => flagsOf(...argv)).not.toThrow()
  })
})
