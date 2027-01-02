import { _electron as electron, type ElectronApplication } from '@playwright/test'
import { join } from 'path'
import { isolatedEnv } from './isolatedEnv'

// Launch the built app's backend process. Every instance is pointed at the
// test's own userData dir (--user-data-dir): the default dir is shared by
// app name, so parallel workers would otherwise race on Electron/Chromium's
// lock and cache files there and the loser fails to spawn (Linux "spawn
// ETXTBSY", Windows "Process failed to launch!"). A short retry absorbs any
// residual transient spawn failure. The app is launched with --background, so that a test run does
// not take the focus, unless `background` is false. `env` is added to its environment.
export async function launchApp(
  { userDataDir }: { userDataDir: string },
  args: string[] = [],
  { background = true, env = {} }: { background?: boolean; env?: Record<string, string> } = {}
): Promise<ElectronApplication> {
  const entry = join(process.cwd(), 'out/backend/index.js')
  const keepLog = join(process.cwd(), 'tests/support/keep-log.cjs')
  const recordFocus = join(process.cwd(), 'tests/support/record-focus.cjs')
  const recordPosition = join(process.cwd(), 'tests/support/record-position.cjs')
  const maxAttempts = 3
  let lastError: unknown
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await electron.launch({
        args: [
          ...['-r', keepLog, '-r', recordFocus, '-r', recordPosition],
          ...[entry, `--user-data-dir=${userDataDir}`],
          ...(background ? ['--background'] : []),
          ...args
        ],
        env: { ...isolatedEnv(userDataDir), ...env }
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const transient =
        message.includes('ETXTBSY') ||
        message.includes('Process failed to launch') ||
        message.includes('being used by another process')
      if (!transient || attempt === maxAttempts) {
        throw error
      }
      lastError = error
      await new Promise((resolve) => setTimeout(resolve, 250 * attempt))
    }
  }
  throw lastError
}
