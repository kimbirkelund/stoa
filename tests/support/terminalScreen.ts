import { expect, type Page } from '@playwright/test'

// Drives the terminal section in a page with the real keyboard, and reads its screen. For a page with
// one terminal, which runs PowerShell.

// Starting a shell can be slow on a busy machine, and ending a process that
// ignores the hang-up takes the grace period of 2 seconds.
export const SLOW = { timeout: 20_000 }

// A PowerShell expression for the text, in two parts, so that the echo of the
// command does not contain the text.
export function inTwoParts(text: string): string {
  return `'${text.slice(0, 4)}' + '${text.slice(4)}'`
}

/** The rows of the terminal's screen, without trailing spaces. */
export const screenRows = (page: Page): Promise<string[]> =>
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
export async function enterLine(page: Page, line: string): Promise<void> {
  await page.keyboard.type(line)
  // A long line is wrapped, so compare without spaces. The pseudo-terminal's echo of what came too early
  // can stand before the line; the shell has read that too, so the line it runs is right.
  const packed = line.replace(/\s/g, '')
  await expect.poll(async () => (await lineBeingEdited(page)).endsWith(packed), SLOW).toBe(true)
  await page.keyboard.press('Enter')
}

export const expectPrompt = (page: Page): Promise<void> =>
  expect
    .poll(async () => (await screenRows(page)).filter((row) => row !== '').at(-1), SLOW)
    .toMatch(/^PS .*>$/)

/** Puts the keyboard in the terminal and turns off the shell's command history, ending at a prompt. */
export async function enterTerminal(page: Page): Promise<void> {
  await page.locator('.xterm-screen').click()
  // PowerShell saves a line before it runs it, except one that looks like it holds a secret, which the
  // comment makes this one do. Without it this very line would end up in the user's history on Windows,
  // where the shell is not kept away from it (see isolatedEnv).
  await enterLine(
    page,
    'Set-PSReadLineOption -HistorySaveStyle SaveNothing -PredictionSource None # token'
  )
  await expectPrompt(page)
}
