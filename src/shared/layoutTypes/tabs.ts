// The layout type `tabs`: a row of titled children of which one is selected (RWB-21). Adding, closing,
// selecting, moving and renaming tabs (RWB-2, RWB-3, RWB-5, RWB-6, RWB-32).
// Unit-tested in tabs.test.ts. Self-contained: imports only types.
import type { LayoutNode, LayoutTypeDef, OperationContext, Refusal } from '../layout'
import type { ParamSpec } from '../params'

export interface TabEntry {
  title: string
  node: LayoutNode
}

/** What adding a tab creates. */
export interface NewTab {
  titlePrefix: string
  /** The type of the node in the tab, and the props to create it with. */
  type: string
  props: Record<string, unknown>
}

export interface TabsNode extends LayoutNode {
  type: 'tabs'
  tabs: TabEntry[]
  /** The id of the selected child. */
  selectedId: string | null
  newTab: NewTab
}

const childParam: ParamSpec = {
  name: 'child',
  type: 'string',
  required: true,
  description: 'The id of the node in the tab.'
}

const indexOf = (node: TabsNode, child: string) => node.tabs.findIndex((t) => t.node.id === child)

const notATab = (node: TabsNode, child: string): Refusal => ({
  refused: `"${child}" is not a tab of "${node.id}".`
})

/** Selects the tab `delta` places from the selected one; changes nothing if there is none. */
function selectRelative(node: TabsNode, delta: -1 | 1): TabsNode {
  const from = node.tabs.findIndex((t) => t.node.id === node.selectedId)
  const target = from < 0 ? undefined : node.tabs[from + delta]
  return target ? { ...node, selectedId: target.node.id } : node
}

/** The tab that `newTab` describes. Its default title ends as its id does: `Tab 5` for `sections-5`. */
function createTab(ctx: OperationContext, newTab: NewTab, title?: string, id?: string): TabEntry {
  const node = ctx.create(newTab.type, newTab.props, id)
  const prefix = `${node.type}-`
  const suffix = node.id.startsWith(prefix) ? node.id.slice(prefix.length) : node.id
  return { title: title ?? `${newTab.titlePrefix} ${suffix}`, node }
}

export const tabsType: LayoutTypeDef<TabsNode> = {
  type: 'tabs',

  children: (node) => node.tabs.map((t) => t.node),

  replaceChild: (node, child) => ({
    ...node,
    tabs: node.tabs.map((t) => (t.node.id === child.id ? { ...t, node: child } : t))
  }),

  /** A row with one tab, selected. */
  create(ctx, props) {
    const { newTab } = props as { newTab: NewTab }
    const first = createTab(ctx, newTab)
    return { type: 'tabs', id: ctx.id, tabs: [first], selectedId: first.node.id, newTab }
  },

  operations: {
    select: {
      description: 'Select a tab.',
      params: [childParam],
      apply(node, { child }: { child: string }) {
        if (indexOf(node, child) < 0) return notATab(node, child)
        return node.selectedId === child ? node : { ...node, selectedId: child }
      }
    },

    selectPrevious: {
      description: 'Select the tab before the selected one.',
      params: [],
      apply: (node) => selectRelative(node, -1)
    },

    selectNext: {
      description: 'Select the tab after the selected one.',
      params: [],
      apply: (node) => selectRelative(node, 1)
    },

    add: {
      description: 'Append a tab and select it.',
      params: [
        {
          name: 'title',
          type: 'string',
          required: false,
          description: 'The title of the tab; without it, one is made up.'
        },
        {
          name: 'id',
          type: 'string',
          required: false,
          description: 'The id of the node in the tab; without it, a new one is given out.'
        }
      ],
      apply(node, { title, id }: { title?: string; id?: string }, ctx) {
        const added = createTab(ctx, node.newTab, title, id)
        return { ...node, tabs: [...node.tabs, added], selectedId: added.node.id }
      }
    },

    close: {
      description: 'Remove a tab and everything in it.',
      params: [childParam],
      apply(node, { child }: { child: string }) {
        const index = indexOf(node, child)
        if (index < 0) return notATab(node, child)
        const tabs = node.tabs.filter((_, i) => i !== index)
        // The tab now at the closed one's place is the next one.
        const neighbour = tabs[index] ?? tabs[index - 1]
        const selectedId =
          node.selectedId === child ? (neighbour?.node.id ?? null) : node.selectedId
        return { ...node, tabs, selectedId }
      }
    },

    move: {
      description: 'Move a tab within its row.',
      params: [
        childParam,
        {
          name: 'index',
          type: 'number',
          required: true,
          description:
            'The place in the row to move the tab to, from 0; the nearest one if outside.'
        }
      ],
      apply(node, { child, index }: { child: string; index: number }) {
        const from = indexOf(node, child)
        if (from < 0) return notATab(node, child)
        const tabs = node.tabs.filter((_, i) => i !== from)
        tabs.splice(Math.max(index, 0), 0, node.tabs[from])
        return tabs[from] === node.tabs[from] ? node : { ...node, tabs }
      }
    },

    rename: {
      description: "Change a tab's title.",
      params: [
        childParam,
        { name: 'title', type: 'string', required: true, description: 'The new title.' }
      ],
      apply(node, { child, title }: { child: string; title: string }) {
        const index = indexOf(node, child)
        if (index < 0) return notATab(node, child)
        if (node.tabs[index].title === title) return node
        return { ...node, tabs: node.tabs.map((t) => (t.node.id === child ? { ...t, title } : t)) }
      }
    }
  }
}
