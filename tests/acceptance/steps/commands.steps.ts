import { expect } from '@playwright/test'
import type { CommandDef } from '../../../src/shared/commands'
import { findNode, type LayoutNode } from '../../../src/shared/layout'
import type { SectionsNode } from '../../../src/shared/layoutTypes/sections'
import { askEndpoint } from '../../support/controlEndpoint'
import { When, Then, type ShellWorld } from '../fixtures'

// Step definitions for the Commands acceptance features
// (docs/features/commands/acceptance/*.feature). Opening the workspace and the error codes reuse the
// steps of workspaces.steps.ts and control-endpoint.steps.ts.

/** The workspace that the background of the feature opens. */
const WORKSPACE = 'work'

const ask = (world: ShellWorld, request: string, args: Record<string, unknown> = {}) =>
  askEndpoint(world.userDataDir, WORKSPACE, request, args)

/** The result of the last request; fails if it was answered with an error. */
function resultOf({ answer }: ShellWorld): unknown {
  expect(answer).toHaveProperty('result')
  return (answer as { result: unknown }).result
}

When('the commands for the node {string} are listed', async ({ shell }, node: string) => {
  shell.answer = await ask(shell, 'commands.list', { node })
})

Then('the list has the command {string}', ({ shell }, id: string) => {
  const found = (resultOf(shell) as CommandDef[]).filter((def) => def.id === id)
  // RCM-1
  expect(found).toEqual([
    {
      id,
      description: expect.stringMatching(/\S/),
      scope: expect.stringMatching(/^(workspace|node)$/),
      nodeTypes: expect.any(Array),
      params: expect.any(Array),
      runsIn: expect.stringMatching(/^(backend|frontend)$/)
    }
  ])
})

Then('the list does not have the command {string}', ({ shell }, id: string) => {
  const ids = (resultOf(shell) as CommandDef[]).map((def) => def.id)
  expect(ids).not.toContain(id)
})

When(
  'the command {string} is run on the node {string} with the arguments {string}',
  async ({ shell }, command: string, node: string, json: string) => {
    const args = JSON.parse(json) as Record<string, unknown>
    shell.answer = await ask(shell, 'commands.run', { command, node, args })
  }
)

Then('the command answers that the layout changed, with the id of the added node', ({ shell }) => {
  expect(resultOf(shell)).toEqual({ changed: true, created: expect.any(String) })
  shell.addedNode = (resultOf(shell) as { created: string }).created
})

Then(
  'the command answers that the layout changed, without the id of an added node',
  ({ shell }) => {
    expect(resultOf(shell)).toEqual({ changed: true })
  }
)

Then(
  'the layout has the added node as the last section of {string}',
  async ({ shell }, id: string) => {
    const layout = await ask(shell, 'layout.get')
    const root = resultOf({ ...shell, answer: layout }) as LayoutNode
    const deck = findNode({ root, nextId: 0, usedIds: [] }, id) as SectionsNode
    expect(deck.sections.at(-1)?.node).toEqual({ type: 'terminal', id: shell.addedNode })
  }
)

Then('the section deck shows the added terminal section', async ({ shell }) => {
  // The title of a section ends as its id does.
  const title = shell.addedNode!.replace('terminal-', 'Section ')
  const section = shell.window!.getByRole('region', { name: title, exact: true })
  await expect(section.locator('.xterm')).toBeVisible()
})

Then('focus is inside the content of the first section', async ({ shell }) => {
  const first = shell.window!.getByRole('region').first()
  await expect(first.locator('.section-deck__content :focus')).toHaveCount(1)
})
