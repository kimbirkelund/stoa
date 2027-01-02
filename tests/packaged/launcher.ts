import { spawn, spawnSync, type ChildProcess } from 'child_process'
import { dirname, join } from 'path'
import { isolatedEnv } from '../support/isolatedEnv'

/** How a call of the launcher ended, and what it wrote. */
export interface LauncherResult {
  code: number | null
  stdout: string
  stderr: string
}

/** The launcher in the packaged app with this executable (RCL-35). */
function launcherOf(executable: string): string {
  const directory = dirname(executable)
  return (
    {
      darwin: join(directory, '../Resources/bin/stoa'),
      win32: join(directory, 'resources/bin/stoa.cmd')
    }[process.platform as string] ?? join(directory, 'resources/bin/stoa')
  )
}

/**
 * Runs the launcher with `directory` for the files of the client and of the app that it starts.
 * `NODE_OPTIONS` names a module that does not exist, so the client fails if it gets that.
 * `onStart` gets the process, for `endLauncher`.
 */
export function runLauncher(
  executable: string,
  directory: string,
  args: readonly string[],
  onStart: (child: ChildProcess) => void
): Promise<LauncherResult> {
  const launcher = launcherOf(executable)
  const env = {
    ...isolatedEnv(directory),
    NODE_OPTIONS: '--require=stoa-no-such-module',
    STOA_APP_PATH: undefined
  }
  const child =
    process.platform === 'win32'
      ? // Node starts no command script by itself. With /s, cmd removes the outer quotes only.
        spawn(
          'cmd.exe',
          ['/d', '/s', '/c', `"${[launcher, ...args].map((arg) => `"${arg}"`).join(' ')}"`],
          { env, stdio: ['ignore', 'pipe', 'pipe'], windowsVerbatimArguments: true }
        )
      : spawn(launcher, args, { env, stdio: ['ignore', 'pipe', 'pipe'] })
  onStart(child)
  const result: LauncherResult = { code: null, stdout: '', stderr: '' }
  child.stdout.setEncoding('utf8').on('data', (text: string) => (result.stdout += text))
  child.stderr.setEncoding('utf8').on('data', (text: string) => (result.stderr += text))
  return new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('close', (code) => resolve({ ...result, code }))
  })
}

/** Ends a call of the launcher that has not ended yet, such as one that a test timed out on. */
export function endLauncher({ pid, exitCode, signalCode }: ChildProcess): void {
  if (pid === undefined || exitCode !== null || signalCode !== null) return
  // On Windows the client is a child of the launcher; elsewhere it has taken the launcher's place.
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(pid), '/t', '/f'], { timeout: 30_000 })
  } else {
    endProcess(pid)
  }
}

/**
 * Ends every process that has `marker` in its command line, as the apps that the client starts are no
 * children of the test. `marker` is letters, digits and spaces, since `pgrep` takes a pattern.
 */
export function endProcessesWith(marker: string): void {
  // Both print process ids only: a command line can hold a newline, so it is not safe to parse.
  const [file, args] =
    process.platform === 'win32'
      ? [
          'powershell.exe',
          [
            '-NoProfile',
            '-Command',
            'Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($env:STOA_TEST_MARKER) } | ForEach-Object { $_.ProcessId }'
          ]
        ]
      : ['pgrep', ['-f', '--', marker]]
  const { error, status, stdout, stderr } = spawnSync(file, args, {
    encoding: 'utf8',
    env: { ...process.env, STOA_TEST_MARKER: marker },
    timeout: 30_000
  })
  if (error) throw error
  // `pgrep` exits with 1 when it finds none.
  const isNone = status === 1 && process.platform !== 'win32'
  if (status !== 0 && !isNone) throw new Error(`${file} ended with ${status}: ${stderr}`)
  for (const pid of stdout.split(/\s+/).filter((text) => text !== '')) endProcess(Number(pid))
}

function endProcess(pid: number): void {
  try {
    process.kill(pid, 'SIGKILL')
  } catch {
    // It has ended already.
  }
}
