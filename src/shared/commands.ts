// Commands as data: what defines one (RCM-1), which apply to a type of node (RCM-6), those that act on
// the window only (RCM-21), and the command that each key command stands for (RCM-30).
// Unit-tested in commands.test.ts; no DOM, no React.
import type { ParamSpec } from './params'
import type { ContentCommand, DeckCommand } from './sections'
import type { TabCommand } from './tabs'

export interface CommandDef {
  /** The dotted name, such as `tabs.select`. */
  id: string
  /** What the command does, in a sentence. */
  description: string
  /** `workspace`: it has no target. `node`: it acts on one node of the layout. */
  scope: 'workspace' | 'node'
  /** The types of node that a `node` command applies to; empty for a `workspace` command. */
  nodeTypes: readonly string[]
  params: readonly ParamSpec[]
  /** The process that carries the command out. */
  runsIn: 'backend' | 'frontend'
}

/** The commands that can be run on a node of the type, with those of the workspace (RCM-6). */
export const applicable = (defs: readonly CommandDef[], nodeType: string): CommandDef[] =>
  defs.filter((def) => def.scope === 'workspace' || def.nodeTypes.includes(nodeType))

const windowOnly = (
  id: string,
  description: string,
  params: readonly ParamSpec[] = []
): CommandDef => ({
  id,
  description,
  scope: 'node',
  nodeTypes: ['sections'],
  params,
  runsIn: 'frontend'
})

/** The commands that act on what the window shows and leave the layout unchanged (RCM-21). */
export const windowOnlyCommands: readonly CommandDef[] = [
  windowOnly('sections.scroll', 'Scroll the deck by one step.', [
    {
      name: 'direction',
      type: 'string',
      required: true,
      description: 'The direction to scroll in: "left" or "right".'
    }
  ]),
  windowOnly('sections.enterContent', "Move focus into the content of the deck's focused section."),
  windowOnly(
    'sections.leaveContent',
    "Move focus from the content of the deck's focused section back to the section."
  )
]

/** The id of the command that each key command of the tab control and the deck stands for (RCM-30). */
export const keyCommands: Readonly<Record<TabCommand | DeckCommand | ContentCommand, string>> = {
  previousOuter: 'tabs.selectPrevious',
  nextOuter: 'tabs.selectNext',
  previousInner: 'tabs.selectPrevious',
  nextInner: 'tabs.selectNext',
  moveOuterPrevious: 'tabs.move',
  moveOuterNext: 'tabs.move',
  moveInnerPrevious: 'tabs.move',
  moveInnerNext: 'tabs.move',
  close: 'tabs.close',
  add: 'tabs.add',
  focusPrevious: 'sections.focusPrevious',
  focusNext: 'sections.focusNext',
  scrollLeft: 'sections.scroll',
  scrollRight: 'sections.scroll',
  enterContent: 'sections.enterContent',
  leaveContent: 'sections.leaveContent'
}
