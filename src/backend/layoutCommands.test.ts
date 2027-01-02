import { describe, expect, it } from 'vitest'
import { findNode, initialLayout, LAYOUT_TYPES } from '../shared/layout'
import { commandsOf } from '../shared/layoutCommands'
import { CommandRegistry } from './commands/registry'
import { LayoutStore } from './layout'
import { registerLayoutCommands } from './layoutCommands'

// Unit tier: the commands of the layout in a registry, on a real layout — `layout.get` (RCM-15), one
// command per operation (RCM-16, RCM-17), their answers (RCM-18) and refusals (RCM-19).
const INNER = 'tabs-1'
const DECK = 'sections-2'

function setup() {
  const layout = new LayoutStore()
  const registry = new CommandRegistry((id) => findNode(layout.get(), id)?.type)
  registerLayoutCommands(registry, layout)
  return { layout, registry }
}

describe('registerLayoutCommands', () => {
  it('registers layout.get and a command for each operation (RCM-16)', () => {
    const [get, ...others] = setup().registry.list()
    expect(get).toMatchObject({ id: 'layout.get', scope: 'workspace', nodeTypes: [], params: [] })
    expect(others).toEqual(commandsOf(LAYOUT_TYPES.values()))
  })

  it('layout.get answers the root node only (RCM-15)', () => {
    const { registry } = setup()
    expect(registry.run('layout.get', undefined, {})).toEqual(initialLayout().root)
  })

  it('changes the layout and answers the id of an added node (RCM-17, RCM-18)', () => {
    const { layout, registry } = setup()
    expect(registry.run('tabs.add', INNER, { title: 'Logs' })).toEqual({
      changed: true,
      created: 'sections-5'
    })
    expect(findNode(layout.get(), 'sections-5')).toBeDefined()
  })

  it('adds a section of a type that does not exist (RCM-20)', () => {
    const { layout, registry } = setup()
    expect(registry.run('sections.add', DECK, { type: 'no-such' })).toEqual({
      changed: true,
      created: 'no-such-5'
    })
    expect(findNode(layout.get(), 'no-such-5')).toEqual({ type: 'no-such', id: 'no-such-5' })
  })

  it('answers without an id when nothing was added (RCM-18)', () => {
    const { registry } = setup()
    expect(registry.run('sections.focusNext', DECK, {})).toStrictEqual({ changed: true })
    expect(registry.run('sections.focusNext', DECK, {})).toStrictEqual({ changed: false })
  })

  it('answers a refusal with its reason, and keeps the layout (RCM-19)', () => {
    const { layout, registry } = setup()
    const before = layout.get()
    expect(() => registry.run('tabs.select', INNER, { child: 'nope' })).toThrow(
      expect.objectContaining({ code: 'refused', message: `"nope" is not a tab of "${INNER}".` })
    )
    expect(layout.get()).toBe(before)
  })
})
