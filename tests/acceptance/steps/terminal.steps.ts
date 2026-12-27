import { expect, type Page } from '@playwright/test'
import { Given, When, Then, isRunning, type ShellWorld } from '../fixtures'

// Step definitions for the Terminal acceptance features
// (docs/features/terminal/acceptance/*.feature). Those for sessions drive the
// plugin's main half through window.stoa.plugins in the page; those for the
// terminal section, at the end, use the real keyboard and read the screen.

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

// A PowerShell expression for the text, in two parts, so that the echo of the
// command does not contain the text.
function inTwoParts(text: string): string {
  return `'${text.slice(0, 4)}' + '${text.slice(4)}'`
}

async function typeLine(page: Page, line: string): Promise<void> {
  await page.evaluate(({ id, data }) => window.stoa.plugins.send('terminal', 'write', id, data), {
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

// --- The terminal section ---

const terminalSection = (page: Page) =>
  page.getByRole('region').filter({ has: page.locator('.xterm') })

/** The rows of the terminal's screen, without trailing spaces. */
const screenRows = (page: Page): Promise<string[]> =>
  page
    .locator('.xterm-rows > div')
    .evaluateAll((rows) =>
      rows.map((row) => (row.textContent ?? '').replaceAll('\u00a0', ' ').trimEnd())
    )

// What stands after the last prompt, without spaces; empty until the shell has coloured some of it.
const lineBeingEdited = (page: Page): Promise<string> =>
  page.locator('.xterm-rows > div').evaluateAll((rows) => {
    const start = rows.map((row) => /^PS .*>/.test(row.textContent ?? '')).lastIndexOf(true)
    const edited = start < 0 ? [] : rows.slice(start)
    if (!edited.some((row) => row.querySelector('[class*="xterm-fg-"]'))) return ''
    const text = edited.map((row) => row.textContent ?? '').join('')
    return text.replace(/^PS .*?>/, '').replace(/\s/g, '')
  })

// Types a line and enters it once the shell has taken it. Between showing its prompt and reading a
// line, PowerShell leaves the keyboard to the pseudo-terminal, which echoes what is typed but turns
// Enter into another key. The shell's own echo is told by its colours: it colours the command.
async function enterLine(page: Page, line: string): Promise<void> {
  await page.keyboard.type(line)
  // A long line is wrapped, so compare without spaces. The pseudo-terminal's echo of what came too early
  // can stand before the line; the shell has read that too, so the line it runs is right.
  const packed = line.replace(/\s/g, '')
  await expect.poll(async () => (await lineBeingEdited(page)).endsWith(packed), SLOW).toBe(true)
  await page.keyboard.press('Enter')
}

const expectPrompt = (page: Page): Promise<void> =>
  expect
    .poll(async () => (await screenRows(page)).filter((row) => row !== '').at(-1), SLOW)
    .toMatch(/^PS .*>$/)

When('the user adds a terminal section', async ({ shell }) => {
  await shell.window!.getByRole('button', { name: 'Add terminal' }).click()
})

Then('the terminal shows a prompt', async ({ shell }) => {
  await expectPrompt(shell.window!)
})

When('the user goes to the terminal and turns off its command history', async ({ shell }) => {
  const page = shell.window!
  await page.locator('.xterm-screen').click()
  // PowerShell saves a line before it runs it, except one that looks like it holds a secret, which the
  // comment makes this one do. Without it this very line would end up in the user's history on Windows,
  // where the shell is not kept away from it (see launchApp).
  await enterLine(
    page,
    'Set-PSReadLineOption -HistorySaveStyle SaveNothing -PredictionSource None # token'
  )
  await expectPrompt(page)
})

When('the user types {string} into the terminal', async ({ shell }, line: string) => {
  await enterLine(shell.window!, line)
})

When('the user types a command that puts together {string}', async ({ shell }, text: string) => {
  await enterLine(shell.window!, `Write-Output (${inTwoParts(text)})`)
})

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
