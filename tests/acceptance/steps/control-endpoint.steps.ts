import { expect, type ElectronApplication } from '@playwright/test'
import { spawn } from 'child_process'
import electronPath from 'electron'
import { existsSync } from 'fs'
import { join } from 'path'
import {
  Given,
  When,
  Then,
  hasExited,
  killApp,
  launchApp,
  pidOf,
  type ShellWorld
} from '../fixtures'
import { windowPositionArgs } from '../../support/windowPosition'
import { askEndpoint, endpointOf } from '../../support/controlEndpoint'
import { isolatedEnv } from '../../support/isolatedEnv'
import { SLOW } from '../../support/terminalScreen'

// Step definitions for the control endpoint, and for workspaces that another
// process holds (docs/features/{control-endpoint,workspaces,workspace-launcher}/
// acceptance/*.feature). That process is `shell.holder`.

type CountingGlobal = typeof globalThis & { focusRequests?: number }

/**
 * Hides the window, and from then on counts the requests to focus the app: whether it gets the
 * focus is up to the window manager, and CI has none.
 */
async function hideWindow(app: ElectronApplication): Promise<void> {
  // A window shows itself once it is ready, which must not happen after it was hidden.
  await expect.poll(() => isWindowVisible(app)).toBe(true)
  await app.evaluate(({ app, BrowserWindow }) => {
    const counting = globalThis as CountingGlobal
    counting.focusRequests = 0
    const focus = app.focus.bind(app)
    app.focus = (options) => {
      counting.focusRequests!++
      focus(options)
    }
    BrowserWindow.getAllWindows()[0].hide()
  })
  await expect.poll(() => isWindowVisible(app)).toBe(false)
}

const isWindowVisible = (app: ElectronApplication): Promise<boolean> =>
  app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isVisible() ?? false)

const focusRequests = (app: ElectronApplication): Promise<number | undefined> =>
  app.evaluate(() => (globalThis as CountingGlobal).focusRequests)

async function startHolder(world: ShellWorld, workspace: string): Promise<void> {
  world.holder = await launchApp(world, [`--workspace=${workspace}`])
  const page = await world.holder.firstWindow()
  await expect(page.getByTestId('workspace-view')).toContainText(workspace)
  await expectHeldBy(world, workspace, world.holder)
}

async function expectHeldBy(
  world: ShellWorld,
  workspace: string,
  app: ElectronApplication
): Promise<void> {
  expect(await askEndpoint(world.userDataDir, workspace, 'ping')).toEqual({
    result: { workspace, pid: pidOf(world, app), protocol: 1, ready: expect.any(Boolean) }
  })
}

async function expectReady(world: ShellWorld, workspace: string, ready: boolean): Promise<void> {
  await expect
    .poll(() => askEndpoint(world.userDataDir, workspace, 'ping'))
    .toMatchObject({ result: { ready } })
}

const launcherEntry = (world: ShellWorld, workspace: string) =>
  world.window!.getByTestId('workspace-launcher').getByRole('listitem').filter({
    hasText: workspace
  })

const MARK = '.workspace-launcher__mark'

Given('another Stoa process holds the workspace {string}', async ({ shell }, name: string) => {
  await startHolder(shell, name)
})

Given(
  'another Stoa process that held the workspace {string} was killed',
  async ({ shell }, name: string) => {
    await startHolder(shell, name)
    await killApp(shell, shell.holder!)
    // Otherwise the scenario would not be about a stale socket. A pipe ends with its process.
    if (process.platform !== 'win32') {
      expect(existsSync(await endpointOf(shell.userDataDir, name))).toBe(true)
    }
  }
)

Given('the main window is hidden', async ({ shell }) => {
  await hideWindow(shell.app!)
})

Given('the window of the process that holds {string} is hidden', async ({ shell }) => {
  await hideWindow(shell.holder!)
})

When(
  'a second Stoa process is started with the same user-data directory and workspace {string}',
  ({ shell }, name: string) => {
    // Not through Playwright, which takes a process that quits at once for one that failed to start.
    // Like Playwright, without the sandbox on Linux, which CI does not allow.
    const args = [
      ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
      join(process.cwd(), 'out/backend/index.js'),
      `--user-data-dir=${shell.userDataDir}`,
      `--workspace=${name}`,
      '--background',
      ...windowPositionArgs([])
    ]
    shell.second = spawn(electronPath as unknown as string, args, {
      env: isolatedEnv(shell.userDataDir),
      stdio: 'ignore'
    })
    shell.processes.push(shell.second)
  }
)

When(
  '{string} is sent to the endpoint of the workspace {string}',
  async ({ shell }, command: string, name: string) => {
    shell.answer = await askEndpoint(shell.userDataDir, name, command)
  }
)

// For a page without a workbench. A reload would show the same only until the workbench listens again.
When('the window leaves its page', async ({ shell }) => {
  await shell.window!.goto('about:blank')
})

// In the page, as moving the focus takes a window manager.
When('the launcher window receives a focus event', async ({ shell }) => {
  await shell.window!.evaluate(() => window.dispatchEvent(new Event('focus')))
})

Then(
  'the endpoint answers with the workspace {string}, the id of the process, protocol {int} and whether the window is ready',
  ({ shell }, workspace: string, protocol: number) => {
    expect(shell.answer).toEqual({
      result: {
        workspace,
        pid: pidOf(shell, shell.app!),
        protocol,
        ready: expect.any(Boolean)
      }
    })
  }
)

Then(
  'the endpoint of the workspace {string} comes to answer that the window is ready',
  async ({ shell }, name: string) => {
    await expectReady(shell, name, true)
  }
)

Then(
  'the endpoint of the workspace {string} comes to answer that the window is not ready',
  async ({ shell }, name: string) => {
    await expectReady(shell, name, false)
  }
)

Then('the endpoint answers with the error code {string}', ({ shell }, code: string) => {
  expect(shell.answer).toEqual({ code })
})

Then('the endpoint answers that the request succeeded', ({ shell }) => {
  expect(shell.answer).toEqual({ result: null })
})

Then('the focus request has reached the application', async ({ shell }) => {
  expect(await focusRequests(shell.app!)).toBe(1)
})

Then('the focus request has reached the process that holds {string}', async ({ shell }) => {
  expect(await focusRequests(shell.holder!)).toBe(1)
})

Then('the window of the process that holds {string} is visible', async ({ shell }) => {
  await expect.poll(() => isWindowVisible(shell.holder!)).toBe(true)
})

Then('the second process exits with code {int}', async ({ shell }, code: number) => {
  const second = shell.second!
  await expect.poll(() => hasExited(second), SLOW).toBe(true)
  expect([second.exitCode, second.signalCode]).toEqual([code, null])
})

Then(
  'the workspace {string} is still held by the same process',
  async ({ shell }, name: string) => {
    await expectHeldBy(shell, name, shell.holder!)
  }
)

Then(
  'the endpoint of the workspace {string} answers for the launched application',
  async ({ shell }, name: string) => {
    await expectHeldBy(shell, name, shell.app!)
  }
)

Then('the endpoint of the workspace {string} is gone', async ({ shell }, name: string) => {
  // Not a refused connection, which a socket file that was left behind would give.
  await expect(askEndpoint(shell.userDataDir, name, 'ping')).rejects.toMatchObject({
    code: 'ENOENT'
  })
})

Then(
  'the launcher marks the workspace {string} as open in another window',
  async ({ shell }, name: string) => {
    await expect(launcherEntry(shell, name).locator(MARK)).toBeVisible()
  }
)

Then('the launcher does not mark the workspace {string}', async ({ shell }, name: string) => {
  await expect(launcherEntry(shell, name)).toBeVisible()
  await expect(launcherEntry(shell, name).locator(MARK)).toHaveCount(0)
})
