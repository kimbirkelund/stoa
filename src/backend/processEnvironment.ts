export interface ProcessEnvironmentInput {
  /** The environment to start from. It is not changed. */
  base: Readonly<Record<string, string | undefined>>
  /** The stored name of the held workspace, if any. */
  workspace: string | undefined
  nodeId: string
  /** The directory with the `stoa` launcher, if there is one. */
  launcherDirectory: string | undefined
  platform: NodeJS.Platform
}

/** Builds the environment of a process that a plugin starts for a layout node (RPL-58). */
export function buildProcessEnvironment({
  base,
  workspace,
  nodeId,
  launcherDirectory,
  platform
}: ProcessEnvironmentInput): Record<string, string> {
  const environment: Record<string, string> = {}
  for (const [name, value] of Object.entries(base)) {
    if (value !== undefined) environment[name] = value
  }

  // RPL-59: a value in the base is that of another Stoa.
  delete environment.STOA_WORKSPACE
  if (workspace !== undefined) environment.STOA_WORKSPACE = workspace
  environment.STOA_NODE = nodeId

  // RPL-60
  if (launcherDirectory !== undefined) {
    const name = pathVariable(environment, platform)
    const delimiter = platform === 'win32' ? ';' : ':'
    const existing = environment[name]
    environment[name] = existing ? `${launcherDirectory}${delimiter}${existing}` : launcherDirectory
  }
  return environment
}

// Windows ignores the casing of a variable's name and usually has `Path`, but a copy of the
// environment is a plain object, which does not.
function pathVariable(environment: Record<string, string>, platform: NodeJS.Platform): string {
  if (platform !== 'win32') return 'PATH'
  return Object.keys(environment).find((name) => name.toUpperCase() === 'PATH') ?? 'PATH'
}
