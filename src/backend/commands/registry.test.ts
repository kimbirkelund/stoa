import { describe, expect, it, vi } from 'vitest'
import type { CommandDef } from '../../shared/commands'
import { CommandRegistry } from './registry'

// Unit tier (TDD): registering (RCM-2, RCM-3), listing (RCM-5, RCM-6), running (RCM-7, RCM-8) and the
// checks before a command runs (RCM-9 to RCM-13). The nodes are made up: the registry knows none
// but through the function it is given (RCM-4).
const nodes = new Map([
  ['r1', 'row'],
  ['d1', 'deck']
])

const workspaceCommand: CommandDef = {
  id: 'app.hello',
  description: 'Say hello.',
  scope: 'workspace',
  nodeTypes: [],
  params: [{ name: 'name', type: 'string', required: true, description: 'Who to greet.' }],
  runsIn: 'backend'
}
const rowCommand: CommandDef = {
  id: 'row.pick',
  description: 'Pick a place.',
  scope: 'node',
  nodeTypes: ['row'],
  params: [{ name: 'index', type: 'number', required: false, description: 'The place.' }],
  runsIn: 'backend'
}
const deckCommand: CommandDef = {
  id: 'deck.show',
  description: 'Show it.',
  scope: 'node',
  nodeTypes: ['deck'],
  params: [],
  runsIn: 'frontend'
}

function setup() {
  const registry = new CommandRegistry((id) => nodes.get(id))
  const hello = vi.fn((): unknown => 'hello')
  const pick = vi.fn((): unknown => Promise.resolve({ picked: true }))
  registry.register(workspaceCommand, hello)
  registry.register(rowCommand, pick)
  registry.register(deckCommand, () => undefined)
  return { registry, hello, pick }
}

describe('register and unregister', () => {
  it('list and run a command from when it is registered until it is not (RCM-2)', () => {
    const registry = new CommandRegistry(() => undefined)
    const run = () => registry.run('app.hello', undefined, { name: 'x' })
    expect(registry.list()).toEqual([])
    expect(run).toThrow(expect.objectContaining({ code: 'unknown-command' }))

    registry.register(workspaceCommand, () => 'hello')
    expect(registry.list()).toEqual([workspaceCommand])
    expect(run()).toBe('hello')

    registry.unregister('app.hello')
    expect(registry.list()).toEqual([])
    expect(run).toThrow(expect.objectContaining({ code: 'unknown-command' }))
    registry.register(workspaceCommand, () => 'again')
    expect(run()).toBe('again')
  })

  it.each(['ping', 'commands.list', 'commands.run'])('refuse the name %s (RCM-3)', (id) => {
    const { registry } = setup()
    const before = registry.list()
    expect(() => registry.register({ ...workspaceCommand, id }, () => 'mine')).toThrow(id)
    expect(registry.list()).toEqual(before)
  })

  it('refuse an id that is registered, and keep the first command (RCM-3)', () => {
    const { registry } = setup()
    const before = registry.list()
    const second = { ...workspaceCommand, description: 'Another.' }
    expect(() => registry.register(second, () => 'another')).toThrow('app.hello')
    expect(registry.list()).toEqual(before)
    expect(registry.run('app.hello', undefined, { name: 'x' })).toBe('hello')
  })
})

describe('list', () => {
  it('gives every definition without a node (RCM-5)', () => {
    expect(setup().registry.list()).toEqual([workspaceCommand, rowCommand, deckCommand])
  })

  it("gives those that apply to the node's type (RCM-6)", () => {
    const { registry } = setup()
    expect(registry.list('r1')).toEqual([workspaceCommand, rowCommand])
    expect(registry.list('d1')).toEqual([workspaceCommand, deckCommand])
  })

  it('refuses a node that does not exist (RCM-10)', () => {
    expect(() => setup().registry.list('nope')).toThrow(
      expect.objectContaining({ code: 'unknown-node' })
    )
  })
})

describe('run', () => {
  it('runs a workspace command with its arguments (RCM-7)', () => {
    const { registry, hello } = setup()
    expect(registry.run('app.hello', undefined, { name: 'x' })).toBe('hello')
    expect(hello.mock.calls).toEqual([[{ name: 'x' }, undefined]])
  })

  it('runs a node command on its node and gives its result (RCM-7)', async () => {
    const { registry, pick } = setup()
    expect(await registry.run('row.pick', 'r1', { index: 2 })).toEqual({ picked: true })
    expect(pick.mock.calls).toEqual([[{ index: 2 }, 'r1']])
  })

  // Each case also fails every later check that it can, which shows their order (RCM-13).
  it.each([
    ['unknown-command', 'an unknown command (RCM-9)', 'nope', 'nope', { x: 1 }],
    ['unknown-command', 'a built-in property', 'toString', undefined, {}],
    ['invalid-args', 'a node command without a node (RCM-12)', 'row.pick', undefined, { x: 1 }],
    [
      'invalid-args',
      'a workspace command with a node (RCM-12)',
      'app.hello',
      'nope',
      { name: 'x' }
    ],
    ['unknown-node', 'an unknown node (RCM-10)', 'row.pick', 'nope', { x: 1 }],
    ['wrong-node-type', 'a node of another type (RCM-11)', 'row.pick', 'd1', { x: 1 }],
    ['invalid-args', 'an argument that is not declared (RCM-12)', 'row.pick', 'r1', { x: 1 }],
    ['invalid-args', 'an argument of another type (RCM-12)', 'row.pick', 'r1', { index: '1' }],
    ['invalid-args', 'a missing argument (RCM-12)', 'app.hello', undefined, {}],
    ['invalid-args', 'arguments that are no object (RCM-12)', 'row.pick', 'r1', undefined]
  ])('answers %s for %s, and runs nothing', (code, _case, id, node, args) => {
    const { registry, hello, pick } = setup()
    expect(() => registry.run(id, node, args)).toThrow(expect.objectContaining({ code }))
    expect(hello).not.toHaveBeenCalled()
    expect(pick).not.toHaveBeenCalled()
  })
})
