import { expect } from '@playwright/test'
import { existsSync } from 'fs'
import { join } from 'path'
import type { WorkspaceEntry } from '../../../src/cli/format'
import {
  commonAppArgs,
  startCli,
  startElectron,
  StartedApps,
  type CapturedProcess
} from '../../support/runCli'
import { Then, When, hasExited, pidOf, type ShellWorld } from '../fixtures'

// Step definitions for the command-line client (docs/features/cli/acceptance/*.feature), and for an
// app that is given one of its commands (docs/features/shell/acceptance/client-command.feature).

When('the client is run with {string}', async ({ shell }, line: string) => {
  const args = line.split(' ')
  shell.startedApps ??= await StartedApps.listen()
  const client = startCli(shell, args, shell.startedApps)
  shell.processes.push(client.process)
  shell.captured = client
  await client.closed
  // The steps about what the endpoint answers read this too. RCL-5: all of the output is one value.
  shell.answer = args.includes('--json') ? toAnswer(parseOutput(client)) : undefined
})

/** The JSON value that the client wrote; if there is none, the error tells how the client ended. */
function parseOutput({ process, stdout, stderr }: CapturedProcess): unknown {
  try {
    return JSON.parse(stdout)
  } catch (cause) {
    const exit = process.exitCode ?? process.signalCode
    throw new Error(
      `The client did not write one JSON value. It ended with ${exit}.\nStandard output:\n${stdout}\nStandard error:\n${stderr}`,
      { cause }
    )
  }
}

function toAnswer(value: unknown): ShellWorld['answer'] {
  const { error } = (value ?? {}) as { error?: { code: string } }
  return error ? { code: error.code } : { result: value }
}

Then('the client exits with code {int}', ({ shell }, code: number) => {
  const { process, stderr } = shell.captured!
  expect(process.exitCode, stderr).toBe(code)
})

/** What `workspaces list --json` gave for the workspace. */
function entryOf({ answer }: ShellWorld, name: string): WorkspaceEntry | undefined {
  expect(answer).toHaveProperty('result')
  const entries = (answer as { result: WorkspaceEntry[] }).result
  return entries.find((entry) => entry.name === name)
}

Then(
  'the client lists the workspace {string} as {string}, without a process id',
  ({ shell }, name: string, state: string) => {
    expect(entryOf(shell, name)).toEqual({ name, state })
  }
)

Then(
  'the client lists the workspace {string} as {string}, with the id of the process that holds it',
  ({ shell }, name: string, state: string) => {
    expect(entryOf(shell, name)).toEqual({ name, state, pid: pidOf(shell, shell.app!) })
  }
)

Then('the client prints the error code {string}', ({ shell }, code: string) => {
  expect(JSON.parse(shell.captured!.stdout)).toEqual({
    error: { code, message: expect.stringMatching(/\S/) }
  })
})

Then('the client writes a message to standard error', ({ shell }) => {
  expect(shell.captured!.stderr).toMatch(/\S/)
})

When(
  'the Stoa application is started with the client command {string}',
  ({ shell }, command: string) => {
    shell.captured = startElectron(shell.userDataDir, [
      ...['-r', join(process.cwd(), 'tests/support/record-window.cjs')],
      join(process.cwd(), 'out/backend/index.js'),
      ...commonAppArgs(shell.userDataDir),
      ...command.split(' ')
    ])
    shell.processes.push(shell.captured.process)
  }
)

Then(
  'the application exits with code {int} without having opened a window',
  async ({ shell }, code: number) => {
    const { process, closed } = shell.captured!
    // Not waiting for `closed` alone: an app that does not refuse the command stays up.
    await expect.poll(() => hasExited(process)).toBe(true)
    await closed
    expect([process.exitCode, process.signalCode]).toEqual([code, null])
    expect(existsSync(join(shell.userDataDir, 'window-was-opened'))).toBe(false)
  }
)

Then(
  'the application has written that the {string} launcher is the way in',
  ({ shell }, launcher: string) => {
    expect(shell.captured!.stderr).toContain(`Use the "${launcher}" launcher`)
  }
)
