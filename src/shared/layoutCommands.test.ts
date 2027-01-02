import { describe, expect, it } from 'vitest'
import { LAYOUT_TYPES } from './layout'
import { commandsOf } from './layoutCommands'

// Unit tier (TDD): one command for each operation of each layout type (RCM-16).
describe('commandsOf (RCM-16)', () => {
  const commands = commandsOf(LAYOUT_TYPES.values())

  it('gives a command for each operation of each layout type', () => {
    expect(commands.map((def) => def.id).sort()).toEqual(
      [
        'tabs.select',
        'tabs.selectPrevious',
        'tabs.selectNext',
        'tabs.add',
        'tabs.close',
        'tabs.move',
        'tabs.rename',
        'sections.focus',
        'sections.focusPrevious',
        'sections.focusNext',
        'sections.add',
        'sections.remove',
        'sections.move',
        'sections.resize',
        'sections.pin'
      ].sort()
    )
  })

  it('takes the description and the parameters from the operation', () => {
    const { description, params } = LAYOUT_TYPES.get('tabs')!.operations.move
    expect(commands.find((def) => def.id === 'tabs.move')).toEqual({
      id: 'tabs.move',
      description,
      scope: 'node',
      nodeTypes: ['tabs'],
      params,
      runsIn: 'backend'
    })
  })

  it('gives every command a description', () => {
    expect(commands.filter((def) => def.description.trim() === '')).toEqual([])
  })
})
