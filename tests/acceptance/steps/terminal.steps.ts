import { expect, type Page } from '@playwright/test'
import { Given, When, Then, isRunning, type ShellWorld } from '../fixtures'

// Step definitions for the Terminal acceptance features
// (docs/features/terminal/acceptance/*.feature). There is no user interface yet,
// so they drive window.stoa.terminal in the page.

const SESSION = 'session'

// Starting a shell can be slow on a busy machine, and ending a process that
// ignores the hang-up takes the grace period of 2 seconds.
const SLOW = { timeout: 20_000 }

type SessionLog = { output: string; exitCode: number | null }
type LoggedWindow = Window & { sessionLog: SessionLog }

const ESCAPE = String.fromCharCode(27)
const BELL = String.fromCharCode(7)
const CONTROL_SEQUENCES = new RegExp(
  `${ESCAPE}(?:\\[[0-?]*[ -/]*[@-~]|\\][^${BELL}${ESCAPE}]*(?:${BELL}|${ESCAPE}\\\\)|[=>])`,
  'g'
)

async function outputOf(page: Page): Promise<string> {
  const raw = await page.evaluate(() => (window as unknown as LoggedWindow).sessionLog.output)
  return raw.replace(CONTROL_SEQUENCES, '')
}

// Starts a process that prints `pid=<pid>;`, and notes the pid so that the
// process can be looked for, and is ended if the scenario fails.
async function startSession(world: ShellWorld, command: string, args: string[]): Promise<void> {
  const page = world.window!
  await page.evaluate(
    async ({ id, command, args }) => {
      const log: SessionLog = { output: '', exitCode: null }
      ;(window as unknown as LoggedWindow).sessionLog = log
      const { terminal } = window.stoa
      terminal.onData((event) => {
        log.output += event.data
        // Shells ask where the cursor is and wait for the terminal to answer.
        if (event.data.includes('\x1b[6n')) terminal.write(event.id, '\x1b[1;1R')
      })
      terminal.onExit((event) => {
        log.exitCode = event.exitCode
      })
      await terminal.create({ id, command, args, cols: 120, rows: 30 })
    },
    { id: SESSION, command, args }
  )

  const pid = /pid=(\d+);/
  await expect.poll(() => outputOf(page), SLOW).toMatch(pid)
  world.sessionPid = Number(pid.exec(await outputOf(page))![1])
}

async function typeLine(page: Page, line: string): Promise<void> {
  await page.evaluate(({ id, data }) => window.stoa.terminal.write(id, data), {
    id: SESSION,
    data: `${line}\r`
  })
}

Given('another window is open', async ({ shell }) => {
  await shell.app!.evaluate(({ BrowserWindow }) => {
    new BrowserWindow({ show: false })
  })
})

When('a terminal session is started with PowerShell', async ({ shell }) => {
  // The options keep the user's own command history out of it, both ways.
  const setup =
    'Set-PSReadLineOption -HistorySaveStyle SaveNothing -PredictionSource None; ' +
    "Write-Output ('pid=' + $PID + ';')"
  await startSession(shell, 'pwsh', ['-NoLogo', '-NoProfile', '-NoExit', '-Command', setup])
  // What is typed before the prompt is there may be read differently.
  await expect.poll(() => outputOf(shell.window!), SLOW).toMatch(/PS [^\r\n]*>/)
})

When('a terminal session is started with a process that ignores the hang-up', async ({ shell }) => {
  const script =
    "process.on('SIGHUP', () => {}); setInterval(() => {}, 1000); " +
    "console.log('pid=' + process.pid + ';')"
  await startSession(shell, process.execPath, ['-e', script])
})

When(
  'a terminal session is requested with the command {string}',
  async ({ shell }, command: string) => {
    shell.rejection = await shell.window!.evaluate(
      ({ id, command }) =>
        window.stoa.terminal.create({ id, command, cols: 80, rows: 24 }).then(
          () => undefined,
          (error: Error) => error.message
        ),
      { id: SESSION, command }
    )
  }
)

When(
  'a command that puts together {string} is typed into the session',
  async ({ shell }, text: string) => {
    // In two parts, so that the echo of the command does not contain the text.
    const parts = [text.slice(0, 4), text.slice(4)]
    await typeLine(shell.window!, `Write-Output ('${parts[0]}' + '${parts[1]}')`)
  }
)

When('{string} is typed into the session', async ({ shell }, line: string) => {
  await typeLine(shell.window!, line)
})

When('the window of the session is closed', async ({ shell }) => {
  const browserWindow = await shell.app!.browserWindow(shell.window!)
  await browserWindow.evaluate((window: { close(): void }) => window.close())
})

When('the application is told to quit', async ({ shell }) => {
  shell.appProcess = shell.app!.process()
  // The answer is lost when the application is gone before it is sent.
  await shell.app!.evaluate(({ app }) => app.quit()).catch(() => {})
})

Then("the session's output contains {string}", async ({ shell }, text: string) => {
  await expect.poll(() => outputOf(shell.window!), SLOW).toContain(text)
})

Then('the session is reported to have exited with code {int}', async ({ shell }, code: number) => {
  await expect
    .poll(
      () => shell.window!.evaluate(() => (window as unknown as LoggedWindow).sessionLog.exitCode),
      SLOW
    )
    .toBe(code)
  shell.sessionPid = undefined
})

Then('the request is rejected with {string}', ({ shell }, message: string) => {
  expect(shell.rejection).toContain(message)
})

Then("the session's process is gone", async ({ shell }) => {
  await expect.poll(() => isRunning(shell.sessionPid!), SLOW).toBe(false)
  shell.sessionPid = undefined
})

Then('the application is still running', async ({ shell }) => {
  expect(
    await shell.app!.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)
  ).toBe(1)
})

Then('the application exits normally', async ({ shell }) => {
  const appProcess = shell.appProcess!
  await expect.poll(() => appProcess.exitCode ?? appProcess.signalCode, SLOW).toBe(0)
})
