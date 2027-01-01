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
    const next = argv.at(index + 1)
    if (inline) paths.push(inline)
    else if (arg === '--plugin-dir' && next && !next.startsWith('--')) paths.push(next)
  }
  return paths
}

// RSH-2: `--background` asks for a launch that does not take focus.
export function backgroundFromArgv(argv: readonly string[]): boolean {
  return argv.includes('--background')
}
