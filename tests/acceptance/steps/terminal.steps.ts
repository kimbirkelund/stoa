import { expect, type Page } from '@playwright/test'
import { askEndpoint } from '../../support/controlEndpoint'
import {
  enterLine,
  enterTerminal,
  expectPrompt,
  inTwoParts,
  screenRows,
  SLOW
} from '../../support/terminalScreen'
import { When, Then, isRunning, processOf, type ShellWorld } from '../fixtures'

// Step definitions for the Terminal acceptance features
// (docs/features/terminal/acceptance/*.feature). Those for sessions drive the
// plugin's backend through window.stoa.plugins in the page; those for the
// terminal section, at the end, use the real keyboard and read the screen.

const SESSION = 'session'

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
      const { plugins } = window.stoa
      plugins.on('terminal', 'data', (payload) => {
        const event = payload as { id: string; data: string }
        log.output += event.data
        // Shells ask where the cursor is and wait for the terminal to answer.
        if (event.data.includes('\x1b[6n')) {
          plugins.send('terminal', 'write', event.id, '\x1b[1;1R')
        }
      })
      plugins.on('terminal', 'exit', (payload) => {
        log.exitCode = (payload as { exitCode: number }).exitCode
      })
      const options = { id, command, args, cols: 120, rows: 30 }
      const reply = await plugins.invoke('terminal', 'create', options)
      if (!reply.ok) throw new Error(reply.message)
    },
    { id: SESSION, command, args }
  )

  const pid = /pid=(\d+);/
  await expect.poll(() => outputOf(page), SLOW).toMatch(pid)
  world.sessionPid = Number(pid.exec(await outputOf(page))![1])
}

async function typeLine(page: Page, line: string): Promise<void> {
  await page.evaluate(({ id, data }) => window.stoa.plugins.send('terminal', 'write', id, data), {
    id: SESSION,
    data: `${line}\r`
  })
}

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
      async ({ id, command }) => {
        const options = { id, command, cols: 80, rows: 24 }
        const reply = await window.stoa.plugins.invoke('terminal', 'create', options)
        return reply.ok ? undefined : reply.message
      },
      { id: SESSION, command }
    )
  }
)

When(
  'a command that puts together {string} is typed into the session',
  async ({ shell }, text: string) => {
    await typeLine(shell.window!, `Write-Output (${inTwoParts(text)})`)
  }
)

When('{string} is typed into the session', async ({ shell }, line: string) => {
  await typeLine(shell.window!, line)
})

When('the application is told to quit', async ({ shell }) => {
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

Then('the application exits normally', async ({ shell }) => {
  const appProcess = processOf(shell, shell.app!)
  await expect.poll(() => appProcess.exitCode ?? appProcess.signalCode, SLOW).toBe(0)
})

// --- The terminal section ---

const terminalSection = (page: Page) =>
  page.getByRole('region').filter({ has: page.locator('.xterm') })

When('the user adds a terminal section', async ({ shell }) => {
  await shell.window!.getByRole('button', { name: 'Add terminal' }).click()
})

Then('the terminal shows a prompt', async ({ shell }) => {
  await expectPrompt(shell.window!)
})

When('the user goes to the terminal and turns off its command history', async ({ shell }) => {
  await enterTerminal(shell.window!)
})

When('the user types {string} into the terminal', async ({ shell }, line: string) => {
  await enterLine(shell.window!, line)
})

When('the user types a command that puts together {string}', async ({ shell }, text: string) => {
  await enterLine(shell.window!, `Write-Output (${inTwoParts(text)})`)
})

When('the user types a command that prints STOA_WORKSPACE and STOA_NODE', async ({ shell }) => {
  // The echo of the command holds neither line that it prints.
  await enterLine(
    shell.window!,
    "Write-Output ('workspace=' + $env:STOA_WORKSPACE), ('node=' + $env:STOA_NODE)"
  )
})

When(
  'the user types a command that looks for {string} in the output of stoa',
  async ({ shell }, text: string) => {
    await enterLine(
      shell.window!,
      `Write-Output ('listed=' + ((stoa workspaces list | Out-String) -match '${text}'))`
    )
  }
)

/** The ids of the terminal nodes in the layout, or in a part of it. */
const terminalIds = (value: unknown): string[] => {
  if (typeof value !== 'object' || value === null) return []
  const { type, id } = value as { type?: unknown; id?: unknown }
  const own = type === 'terminal' && typeof id === 'string' ? [id] : []
  return [...own, ...Object.values(value).flatMap(terminalIds)]
}

Then(
  'the terminal shows the workspace {string} and the id of its section',
  async ({ shell }, workspace: string) => {
    const layout = await askEndpoint(shell.userDataDir, workspace, 'layout.get')
    const ids = terminalIds(layout)
    expect(ids).toHaveLength(1)
    await expect
      .poll(() => screenRows(shell.window!), SLOW)
      .toEqual(expect.arrayContaining([`workspace=${workspace}`, `node=${ids[0]}`]))
  }
)

When(
  'the user runs a full-screen program that puts together {string} at row {int}, column {int}',
  async ({ shell }, text: string, row: number, column: number) => {
    const page = shell.window!
    await expectPrompt(page)
    await enterLine(
      page,
      `[Console]::Write("\`e[?1049h\`e[2J\`e[${row};${column}H" + ${inTwoParts(text)}); ` +
        '[void][Console]::ReadKey($true); [Console]::Write("`e[?1049l")'
    )
  }
)

When('the user presses {string} in the terminal', async ({ shell }, key: string) => {
  await shell.window!.keyboard.press(key)
})

Then('the terminal shows the line {string}', async ({ shell }, line: string) => {
  await expect.poll(() => screenRows(shell.window!), SLOW).toContain(line)
})

Then('the terminal no longer shows the line {string}', async ({ shell }, line: string) => {
  await expect
    .poll(async () => (await screenRows(shell.window!)).map((row) => row.trim()), SLOW)
    .not.toContain(line)
})

Then(
  'the terminal shows only {string}, at row {int}, column {int}',
  async ({ shell }, text: string, row: number, column: number) => {
    await expect
      .poll(async () => {
        const rows = await screenRows(shell.window!)
        return rows.flatMap((content, i) => (content === '' ? [] : [{ row: i + 1, content }]))
      }, SLOW)
      .toEqual([{ row, content: ' '.repeat(column - 1) + text }])
  }
)

Then('the terminal section shows {string}', async ({ shell }, status: string) => {
  await expect(terminalSection(shell.window!).getByRole('status')).toHaveText(status, SLOW)
})
