// The arguments of the command-line client: the grammar (RCL-3), and the conversion of the flags of
// `run` to what the command declares (RCL-30). Pure; unit-tested in args.test.ts.
import { positionFromArgv } from '../backend/cli'
import type { Args, ParamSpec } from '../shared/params'
import { CliError } from './errors'

/** A flag of `run` for a parameter of the command, as it was written. */
export interface ParamFlag {
  name: string
  /** The text after `=`, or else the argument that follows; absent if there is neither. */
  value?: string
  /** Whether the value is the argument that follows, which a boolean does not take. */
  separate: boolean
}

/** What one call of the client is to do. The names of workspaces are not checked yet. */
export type Invocation =
  | { command: 'workspaces list' }
  | { command: 'workspaces create' | 'workspaces close'; name: string }
  | {
      command: 'workspaces open'
      name: string
      background: boolean
      /** The whole `--position=x,y`, as given. */
      position?: string
      /** What follows `--`. */
      appArgs: readonly string[]
    }
  | { command: 'commands list'; name: string; node?: string }
  | { command: 'run'; id: string; name: string; node?: string; flags: readonly ParamFlag[] }

export type CommandName = Invocation['command']

/** How each command is written, without `--json`. */
const USAGE: Readonly<Record<CommandName, string>> = {
  'workspaces list': 'workspaces list',
  'workspaces create': 'workspaces create <name>',
  'workspaces open': 'workspaces open <name> [--background] [--position=x,y] [-- <app arguments>]',
  'workspaces close': 'workspaces close <name>',
  'commands list': 'commands list -w <name> [--node <id>]',
  run: 'run <command-id> -w <name> [--node <id>] [--<param> <value> ...]'
}

/** The arguments sorted by kind; whether the command takes them is not checked yet. */
interface Scanned {
  /** What is no option and no value of one: the command and its own argument. */
  words: string[]
  name?: string
  node?: string
  /** The options of `run` for the parameters of its command. */
  params: ParamFlag[]
  /** The options of any other command, as given. */
  options: string[]
  /** What follows `--`; absent without one. */
  appArgs?: string[]
}

const usageError = (message: string): CliError => new CliError('usage', message)

/** Whether the arguments ask for JSON (RCL-5). It also holds for arguments that do not parse. */
export function wantsJson(argv: readonly string[]): boolean {
  const end = argv.indexOf('--')
  return argv.slice(0, end === -1 ? undefined : end).includes('--json')
}

/** Parses the arguments after the client's entry. Throws the error `usage` (RCL-4). */
export function parseArgs(argv: readonly string[]): Invocation {
  const scanned = scan(argv)
  const [group, verb] = scanned.words
  if (group === undefined) throw usageError(`No command is given. ${describeAll()}`)

  const name = group === 'run' ? group : [group, verb].filter((word) => word).join(' ')
  const command = (Object.keys(USAGE) as CommandName[]).find((known) => known === name)
  if (command === undefined) throw usageError(`Unknown command "${name}". ${describeAll()}`)
  try {
    return toInvocation(command, scanned)
  } catch (error) {
    if (!(error instanceof CliError)) throw error
    throw usageError(`${error.message} Usage: ${USAGE[command]} [--json]`)
  }
}

const describeAll = (): string =>
  ['Usage, each also with --json:', ...Object.values(USAGE).map((usage) => `  ${usage}`)].join('\n')

function scan(argv: readonly string[]): Scanned {
  const scanned: Scanned = { words: [], params: [], options: [] }
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    const next = argv.at(index + 1)
    if (arg === '--') {
      scanned.appArgs = argv.slice(index + 1)
      break
    } else if (arg === '--json') {
      if (argv.indexOf(arg) < index) throw usageError(`"${arg}" is given more than once.`)
    } else if (arg === '-w' || arg === '--node') {
      const key = arg === '-w' ? 'name' : 'node'
      if (next === undefined || next.startsWith('-')) throw usageError(`"${arg}" needs a value.`)
      if (scanned[key] !== undefined) throw usageError(`"${arg}" is given more than once.`)
      scanned[key] = next
      index++
    } else if (!arg.startsWith('-')) {
      scanned.words.push(arg)
    } else if (scanned.words[0] === 'run' && isParamFlag(arg)) {
      const flag = toParamFlag(arg, next)
      scanned.params.push(flag)
      if (flag.separate) index++
    } else {
      scanned.options.push(arg)
    }
  }
  return scanned
}

// `--node` and `--json` are the client's own in every form (RCL-30), so they are no parameters.
const isParamFlag = (arg: string): boolean => /^--(?!(?:node|json)=)/.test(arg)

/** Takes `next` for the value if it can be one. Whether the parameter takes it is not known yet. */
function toParamFlag(arg: string, next: string | undefined): ParamFlag {
  const equals = arg.indexOf('=')
  if (equals !== -1) {
    return { name: arg.slice(2, equals), value: arg.slice(equals + 1), separate: false }
  }
  const name = arg.slice(2)
  return next === undefined || next === '-w' || next.startsWith('--')
    ? { name, separate: false }
    : { name, value: next, separate: true }
}

function toInvocation(command: CommandName, scanned: Scanned): Invocation {
  const { node, params, appArgs } = scanned
  const [argument, ...extra] = scanned.words.slice(command.split(' ').length)
  const takesArgument = command !== 'workspaces list' && command !== 'commands list'
  const takesWorkspace = command === 'commands list' || command === 'run'
  const isOpen = command === 'workspaces open'

  const background = isOpen && takeOption(scanned.options, (option) => option === '--background')
  const position =
    isOpen && takeOption(scanned.options, (option) => positionFromArgv([option]) !== null)

  const unexpected = [
    ...scanned.options,
    ...(takesArgument || argument === undefined ? [] : [argument]),
    ...extra,
    ...(takesWorkspace || scanned.name === undefined ? [] : ['-w']),
    ...(takesWorkspace || node === undefined ? [] : ['--node']),
    ...(isOpen || appArgs === undefined ? [] : ['--'])
  ]
  if (unexpected.length > 0) throw usageError(`"${unexpected[0]}" does not fit the command.`)

  const required = (value: string | undefined, form: string): string => {
    if (value === undefined) throw usageError(`${form} is missing.`)
    return value
  }
  const workspace = (): string => required(scanned.name, '-w <name>')
  const ofNode = node === undefined ? {} : { node }
  switch (command) {
    case 'workspaces list':
      return { command }
    case 'workspaces create':
    case 'workspaces close':
      return { command, name: required(argument, '<name>') }
    case 'workspaces open':
      return {
        command,
        name: required(argument, '<name>'),
        background: Boolean(background),
        ...(position ? { position } : {}),
        appArgs: appArgs ?? []
      }
    case 'commands list':
      return { command, name: workspace(), ...ofNode }
    case 'run': {
      const id = required(argument, '<command-id>')
      return { command, id, name: workspace(), ...ofNode, flags: params }
    }
  }
}

/** Takes the option that matches out of `options`; undefined if none does. */
function takeOption(options: string[], matches: (option: string) => boolean): string | undefined {
  const index = options.findIndex(matches)
  if (index === -1) return undefined
  const [option] = options.splice(index, 1)
  if (options.some(matches)) throw usageError(`"${option}" is given more than once.`)
  return option
}

/**
 * Converts the flags of `run` to arguments of the types that the command declares (RCL-30). Throws
 * the error `usage` for one that does not fit (RCL-31). A missing argument is left to the endpoint.
 */
export function convertFlags(params: readonly ParamSpec[], flags: readonly ParamFlag[]): Args {
  const args = new Map<string, Args[string]>()
  for (const flag of flags) {
    const param = params.find(({ name }) => name === flag.name)
    if (!param) throw usageError(`The command has no parameter for "--${flag.name}".`)
    if (args.has(flag.name)) throw usageError(`"--${flag.name}" is given more than once.`)
    args.set(flag.name, convertFlag(param.type, flag))
  }
  return Object.fromEntries(args)
}

function convertFlag(type: ParamSpec['type'], flag: ParamFlag): Args[string] {
  const { name, value, separate } = flag
  if (type === 'boolean') {
    if (value === undefined) return true
    if (!separate && (value === 'true' || value === 'false')) return value === 'true'
    throw usageError(`Write "--${name}", "--${name}=true" or "--${name}=false".`)
  }
  if (value === undefined) {
    throw usageError(`"--${name}" needs a value. Write one that starts with "--" after a "=".`)
  }
  if (type === 'string') return value
  const number = Number(value)
  if (value.trim() === '' || !Number.isFinite(number)) {
    throw usageError(`The value of "--${name}" is not a number: "${value}".`)
  }
  return number
}
