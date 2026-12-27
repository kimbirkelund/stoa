import { accessSync, constants, lstatSync, statSync } from 'node:fs'
import { posix, win32 } from 'node:path'

// Finds the program a command names before it is started (RTM-3). A
// pseudo-terminal does not report a missing command on every OS: on macOS the
// session starts and exits at once with code 1.

export interface LookupContext {
  cwd: string
  /** The environment the process gets; its PATH (and PATHEXT) is searched. */
  env: Record<string, string | undefined>
  platform: NodeJS.Platform
  isExecutable(file: string): boolean
}

/** The absolute path of the program `command` names; throws if there is none. */
export function resolveCommand(command: string, context: LookupContext): string {
  const candidates =
    context.platform === 'win32'
      ? windowsCandidates(command, context)
      : posixCandidates(command, context)
  const found = candidates.find((file) => context.isExecutable(file))
  if (found === undefined) throw new Error(`Command not found: ${command}`)
  return found
}

function posixCandidates(command: string, { cwd, env }: LookupContext): string[] {
  if (command.includes('/')) return [posix.resolve(cwd, command)]
  // An empty entry means the working directory, which resolve() makes of it.
  const directories = (env.PATH ?? '/usr/bin:/bin').split(':')
  return directories.map((directory) => posix.resolve(cwd, directory, command))
}

function windowsCandidates(command: string, { cwd, env }: LookupContext): string[] {
  const extensions = (windowsVariable(env, 'PATHEXT') ?? '.COM;.EXE;.BAT;.CMD')
    .split(';')
    .filter((extension) => extension !== '')
  const hasExtension = extensions.some((extension) =>
    command.toLowerCase().endsWith(extension.toLowerCase())
  )
  const names = [
    ...(hasExtension ? [command] : []),
    ...extensions.map((extension) => command + extension)
  ]

  const directories = /[\\/:]/.test(command)
    ? ['.']
    : (windowsVariable(env, 'PATH') ?? '')
        .split(';')
        .map((directory) => directory.replaceAll('"', ''))
        .filter((directory) => directory !== '')
  return directories.flatMap((directory) =>
    names.map((name) => win32.resolve(cwd, directory, name))
  )
}

// Windows ignores the casing of variable names; it is often `Path`.
function windowsVariable(env: LookupContext['env'], name: string): string | undefined {
  const key = Object.keys(env).find((candidate) => candidate.toUpperCase() === name)
  return key === undefined ? undefined : env[key]
}

export function isExecutableFile(file: string): boolean {
  try {
    if (!statSync(file).isFile()) return false
    accessSync(file, constants.X_OK)
    return true
  } catch (err) {
    return isWindowsAppAlias(file, err as NodeJS.ErrnoException)
  }
}

// Programs from the Microsoft Store, pwsh among them, are on PATH as aliases
// that can be started but not opened, so they exist although stat fails.
function isWindowsAppAlias(file: string, statError: NodeJS.ErrnoException): boolean {
  if (process.platform !== 'win32' || statError.code === 'ENOENT') return false
  try {
    return !lstatSync(file).isDirectory()
  } catch {
    return false
  }
}

/** Throws unless `directory` is one a process can be started in. */
export function assertDirectory(directory: string): void {
  try {
    accessSync(directory, constants.X_OK)
    if (statSync(directory).isDirectory()) return
  } catch {
    // Reported below.
  }
  throw new Error(`Working directory not found: ${directory}`)
}
