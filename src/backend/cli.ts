// RWS-1: the startup workspace is named via a `--workspace=<name>` argument.
// Returns the first such name, or null if none is present. Parsing only — the
// name is validated/opened by the storage layer.
export function workspaceNameFromArgv(argv: readonly string[]): string | null {
  for (const arg of argv) {
    const match = /^--workspace=(.+)$/.exec(arg)
    if (match) return match[1]
  }
  return null
}

// RPL-32: plugins directories are named by `--plugin-dir <path>` or `--plugin-dir=<path>` arguments.
// Returns their paths in order. An argument without a path is ignored.
export function pluginDirsFromArgv(argv: readonly string[]): string[] {
  const paths: string[] = []
  for (const [index, arg] of argv.entries()) {
    const [, inline] = /^--plugin-dir=(.*)$/s.exec(arg) ?? []
    const separate = separatePluginDir(argv, index)
    if (inline) paths.push(inline)
    else if (separate) paths.push(separate)
  }
  return paths
}

// The path that a `--plugin-dir` at `index` takes from the next argument, if any.
function separatePluginDir(argv: readonly string[], index: number): string | undefined {
  const next = argv.at(index + 1)
  return argv[index] === '--plugin-dir' && next && !next.startsWith('--') ? next : undefined
}

// RSH-2: `--background` asks for a launch that does not take focus.
export function backgroundFromArgv(argv: readonly string[]): boolean {
  return argv.includes('--background')
}

// RSH-3: `--position=x,y` places the window. Returns the first well-formed position, or null if
// none is present.
export function positionFromArgv(argv: readonly string[]): { x: number; y: number } | null {
  for (const arg of argv) {
    const match = /^--position=(-?\d+),(-?\d+)$/.exec(arg)
    // Adding 0 turns the -0 that `-0` parses to into 0.
    if (match) return { x: Number(match[1]) + 0, y: Number(match[2]) + 0 }
  }
  return null
}

const CLIENT_COMMANDS: readonly string[] = ['workspaces', 'commands', 'run']

// RSH-4: a command of the command-line client, given to the app by mistake. Returns it if it is the
// first argument that is no flag, no value of a flag and not the path of the app, else null. `argv`
// starts with the executable. In development that is plain Electron, which the path of the app follows.
export function clientCommandFromArgv(argv: readonly string[], isPackaged: boolean): string | null {
  let appPathIsNext = !isPackaged
  for (let index = 1; index < argv.length; index++) {
    const arg = argv[index]
    // Electron's own flag for a module to preload, which comes before the path of the app.
    const isPreload = appPathIsNext && (arg === '-r' || arg === '--require')
    if (isPreload || separatePluginDir(argv, index)) index++
    else if (arg.startsWith('-')) continue
    else if (appPathIsNext) appPathIsNext = false
    else return CLIENT_COMMANDS.includes(arg) ? arg : null
  }
  return null
}
