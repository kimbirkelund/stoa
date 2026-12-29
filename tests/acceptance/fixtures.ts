import { test as base, createBdd } from 'playwright-bdd'
import type { ElectronApplication, Page } from '@playwright/test'
import type { ChildProcess } from 'child_process'
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

export { launchApp } from '../support/launchApp'

// Shared per-scenario state ("world"). Steps stash the launched app and its
// window here so later steps can act on them. Each scenario gets its own
// throwaway userData dir; the app is closed and the dir removed when the
// scenario ends.
export type ShellWorld = {
  app?: ElectronApplication
  window?: Page
  userDataDir: string
  /** The application's own process, kept because `app` forgets it on quitting. */
  appProcess?: ChildProcess
  /** The process of the scenario's terminal session, until it is seen to have ended. */
  sessionPid?: number
  /** Why a terminal session was not started. */
  rejection?: string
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
  shell: async ({}, use) => {
    const world: ShellWorld = { userDataDir: mkdtempSync(join(tmpdir(), 'stoa-e2e-')) }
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
    await world.app?.close()
    rmSync(world.userDataDir, { recursive: true, force: true })
  }
})

export const { Given, When, Then } = createBdd(test)
