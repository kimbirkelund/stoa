import { describe, expect, it } from 'vitest'
import { applicable, keyCommands, windowOnlyCommands, type CommandDef } from './commands'
import { LAYOUT_TYPES } from './layout'
import { commandsOf } from './layoutCommands'
import { defaultDeckKeymap } from './sections'
import { defaultKeymap } from './tabs'

// Unit tier (TDD): which commands apply to a type of node (RCM-6), and a command for each key
// command of the tab control and the section deck (RCM-30).
const command = (id: string, scope: CommandDef['scope'], nodeTypes: string[]): CommandDef => ({
  id,
  description: id,
  scope,
  nodeTypes,
  params: [],
  runsIn: 'backend'
})

describe('applicable (RCM-6)', () => {
  const defs = [
    command('w', 'workspace', []),
    command('a', 'node', ['a']),
    command('b', 'node', ['b']),
    command('ab', 'node', ['a', 'b'])
  ]
  const ids = (nodeType: string) => applicable(defs, nodeType).map((def) => def.id)

  it('gives the workspace commands and the node commands for the type, in order', () => {
    expect(ids('a')).toEqual(['w', 'a', 'ab'])
    expect(ids('b')).toEqual(['w', 'b', 'ab'])
  })

  it('gives only the workspace commands for a type without commands', () => {
    expect(ids('c')).toEqual(['w'])
  })
})

describe('keyCommands (RCM-30)', () => {
  const ids = [...commandsOf(LAYOUT_TYPES.values()), ...windowOnlyCommands].map((def) => def.id)
  const commandFor = new Map(Object.entries(keyCommands))

  it.each([...Object.keys(defaultKeymap), ...Object.keys(defaultDeckKeymap)])(
    'has a command that exists for %s',
    (keyCommand) => {
      expect(ids).toContain(commandFor.get(keyCommand))
    }
  )
})
