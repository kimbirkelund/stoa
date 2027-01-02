import { spawn, type ChildProcess } from 'child_process'
import electronPath from 'electron'
import { createServer, type AddressInfo, type Server, type Socket } from 'net'
import { join } from 'path'
import { isolatedEnv } from './isolatedEnv'
import { windowPositionArgs } from './windowPosition'

/** A process that was started to end by itself, and what it has written so far. */
export interface CapturedProcess {
  process: ChildProcess
  stdout: string
  stderr: string
  /** Resolves once the process has ended and nobody can write to its output any more. */
  closed: Promise<void>
}

/** Starts the Electron binary with the directories of the scenario in `directory`. */
export function startElectron(
  directory: string,
  args: readonly string[],
  env: NodeJS.ProcessEnv = {}
): CapturedProcess {
  const child = spawn(electronPath as unknown as string, args, {
    env: { ...isolatedEnv(directory), ...env },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  const captured: CapturedProcess = {
    process: child,
    stdout: '',
    stderr: '',
    closed: new Promise((resolve, reject) => {
      child.once('close', () => resolve())
      child.once('error', reject)
    })
  }
  child.stdout.setEncoding('utf8').on('data', (text: string) => (captured.stdout += text))
  child.stderr.setEncoding('utf8').on('data', (text: string) => (captured.stderr += text))
  return captured
}

/** The arguments that every app of a system test gets, where the test starts it without Playwright. */
export function commonAppArgs(userDataDir: string, { background = true } = {}): string[] {
  return [
    `--user-data-dir=${userDataDir}`,
    // Like Playwright, without the sandbox on Linux, which CI does not allow.
    ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
    ...(background ? ['--background'] : []),
    ...windowPositionArgs([])
  ]
}

/** Starts the built command-line client. What it starts in turn is known to `apps`. */
export function startCli(
  { userDataDir, background }: { userDataDir: string; background: boolean },
  args: readonly string[],
  apps: StartedApps
): CapturedProcess {
  const opensApp = args[0] === 'workspaces' && args[1] === 'open'
  return startElectron(
    userDataDir,
    [
      join(process.cwd(), 'out/backend/cli.js'),
      ...args,
      ...(opensApp ? ['--', ...commonAppArgs(userDataDir, { background })] : [])
    ],
    {
      ELECTRON_RUN_AS_NODE: '1',
      STOA_APP_PATH: join(process.cwd(), 'tests/support/started-app.cjs'),
      STOA_TEST_APPS_PORT: String(apps.port)
    }
  )
}

/**
 * The apps that the client starts, which are no children of the test. Each connects as soon as it
 * runs (see started-app.cjs), and its process id is its own for as long as the connection is open.
 */
export class StartedApps {
  private readonly pids = new Map<Socket, number | undefined>()

  private constructor(private readonly server: Server) {
    server.on('connection', (socket) => {
      this.pids.set(socket, undefined)
      socket.on('data', (line) => this.pids.set(socket, Number(line)))
      // A process that is killed can reset its connection; `close` follows.
      socket.on('error', () => {})
      socket.on('close', () => this.pids.delete(socket))
    })
  }

  static async listen(): Promise<StartedApps> {
    const server = createServer()
    const apps = new StartedApps(server)
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', resolve)
    })
    return apps
  }

  get port(): number {
    return (this.server.address() as AddressInfo).port
  }

  /** Ends every app that still runs. One that connects later than this ends by itself. */
  async end(): Promise<void> {
    // Resolves when every connection is closed too.
    const closed = new Promise<void>((resolve) => this.server.close(() => resolve()))
    for (const [socket, pid] of this.pids) {
      // Without a process id yet, closing the connection ends the app.
      if (pid === undefined) socket.destroy()
      else endProcess(pid)
    }
    await closed
  }
}

function endProcess(pid: number): void {
  try {
    process.kill(pid, 'SIGKILL')
  } catch {
    // It has ended already.
  }
}
