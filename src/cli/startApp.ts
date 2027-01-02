import { spawn } from 'node:child_process'
import type { Invocation } from './args'
import { CliError } from './errors'

export type OpenInvocation = Extract<Invocation, { command: 'workspaces open' }>

/** The arguments of an app that opens the workspace stored as `name` (RCL-22, RCL-24). */
export function appArguments(
  name: string,
  { background, position, appArgs }: OpenInvocation,
  env: NodeJS.ProcessEnv
): string[] {
  return [
    // In development the executable is plain Electron, which takes the path of the app first.
    ...(env.STOA_APP_PATH ? [env.STOA_APP_PATH] : []),
    `--workspace=${name}`,
    ...(background ? ['--background'] : []),
    ...(position === undefined ? [] : [position]),
    ...appArgs
  ]
}

/** The environment of the app, made from that of the client (RCL-23). */
export function appEnvironment(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const result: NodeJS.ProcessEnv = { ...env, ELECTRON_NO_ATTACH_CONSOLE: '1' }
  delete result.ELECTRON_RUN_AS_NODE
  delete result.ELECTRON_RENDERER_URL
  return result
}

/** Starts this executable as an app that runs on by itself. Resolves once the process exists. */
export function startApp(name: string, invocation: OpenInvocation): Promise<void> {
  const app = spawn(process.execPath, appArguments(name, invocation, process.env), {
    detached: true,
    // Nothing of the client's, or whoever reads its output would wait for the app to end.
    stdio: 'ignore',
    env: appEnvironment(process.env)
  })
  app.unref()
  return new Promise((resolve, reject) => {
    app.once('spawn', resolve)
    app.once('error', (error) =>
      reject(new CliError('start-failed', `The app could not be started: ${error.message}`))
    )
  })
}
