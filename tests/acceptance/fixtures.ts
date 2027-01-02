import { test as base, createBdd } from 'playwright-bdd'
import type { ElectronApplication, Page } from '@playwright/test'
import type { ChildProcess } from 'child_process'
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { setTimeout as delay } from 'timers/promises'
import { removeEndpoints, type EndpointAnswer } from '../support/controlEndpoint'
import { launchApp as launch } from '../support/launchApp'
import type { CapturedProcess, StartedApps } from '../support/runCli'
import { windowPositionArgs } from '../support/windowPosition'

// Shared per-scenario state ("world"). Steps stash the launched app and its
// window here so later steps can act on them. Each scenario gets its own
// throwaway userData dir; every app is closed and the dir removed when the
// scenario ends.
export type ShellWorld = {
  app?: ElectronApplication
  window?: Page
  userDataDir: string
  /** Whether apps are launched with --background: not in a scenario tagged @foreground. */
  background: boolean
  /** Another application, which holds a workspace. */
  holder?: ElectronApplication
  /** A process that is started to quit by itself. */
  second?: ChildProcess
  /** The command-line client, or an app that refuses to start, with what it wrote. */
  captured?: CapturedProcess
  /** The apps that the command-line client started; set once the client was run. */
  startedApps?: StartedApps
  /** What the control endpoint answered last, or the command-line client with --json. */
  answer?: EndpointAnswer
  /** The id of the node that a command added last. */
  addedNode?: string
  /** Every application launched, with its process, which the application forgets on quitting. */
  apps: Map<ElectronApplication, ChildProcess>
  /** The id of each application's backend process. */
  pids: Map<ElectronApplication, number>
  /** Every process of the app that was started. */
  processes: ChildProcess[]
  /** The process of the scenario's terminal session, until it is seen to have ended. */
  sessionPid?: number
  /** Why a terminal session was not started. */
  rejection?: string
  /** The pressed state of a pin toggle right after its click, before the backend could answer. */
  pinnedAtOnce?: string | null
}

/** Launches the app, with `env` added to its environment; it is ended when the scenario ends. */
export async function launchApp(
  world: ShellWorld,
  args: string[] = [],
  env: Record<string, string> = {}
): Promise<ElectronApplication> {
  const app = await launch(world, [...windowPositionArgs(args), ...args], {
    background: world.background,
    env
  })
  world.apps.set(app, app.process())
  world.processes.push(app.process())
  world.pids.set(app, await app.evaluate(() => process.pid))
  return app
}

/** The id of the backend process. On Windows, `processOf` is a shell around it. */
export function pidOf(world: ShellWorld, app: ElectronApplication): number {
  return world.pids.get(app)!
}

export function processOf(world: ShellWorld, app: ElectronApplication): ChildProcess {
  return world.apps.get(app)!
}

export function hasExited(process: ChildProcess): boolean {
  return process.exitCode !== null || process.signalCode !== null
}

/** Ends a process at once, if it still runs. */
export async function kill(process: ChildProcess): Promise<void> {
  if (hasExited(process)) return
  const exited = new Promise((resolve) => process.once('exit', resolve))
  process.kill('SIGKILL')
  await exited
}

/** Ends an application at once, if it still runs. */
export async function killApp(world: ShellWorld, app: ElectronApplication): Promise<void> {
  const appProcess = processOf(world, app)
  const pid = world.pids.get(app)
  // Once the process has exited, its id can belong to another one.
  if (!hasExited(appProcess) && pid !== undefined) {
    const exited = new Promise((resolve) => appProcess.once('exit', resolve))
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      // It has ended already.
    }
    await exited
  }
  await kill(appProcess)
}

const CLOSE_LIMIT_MS = 10_000

/** Closes the apps, and ends by force what is left, also if closing fails. */
async function endProcesses(world: ShellWorld): Promise<void> {
  const { apps, processes } = world
  const limit = delay(CLOSE_LIMIT_MS, undefined, { ref: false }).then(() => {
    throw new Error(`An application did not close within ${CLOSE_LIMIT_MS} ms.`)
  })
  try {
    await Promise.race([Promise.all([...apps.keys()].map((app) => app.close())), limit])
  } finally {
    await Promise.all([...apps.keys()].map((app) => killApp(world, app)))
    await Promise.all(processes.map(kill))
  }
}

export function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

export const test = base.extend<{ shell: ShellWorld }>({
  shell: async ({ $tags }, use) => {
    const world: ShellWorld = {
      userDataDir: mkdtempSync(join(tmpdir(), 'stoa-e2e-')),
      background: !$tags.includes('@foreground'),
      apps: new Map(),
      pids: new Map(),
      processes: []
    }
    await use(world)
    // Before the app is closed, so that a failed scenario leaves no process even
    // when closing fails too.
    if (world.sessionPid !== undefined) {
      try {
        process.kill(world.sessionPid, 'SIGKILL')
      } catch {
        // It has ended already.
      }
    }
    try {
      await endProcesses(world)
    } finally {
      // After the client has ended, which could still start one.
      await world.startedApps?.end()
      await removeEndpoints(world.userDataDir)
      // On Windows, a process that is still ending locks its files.
      rmSync(world.userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 })
    }
  }
})

export const { Given, When, Then } = createBdd(test)
