// What the workbench shows of a layout. Pure; unit-tested in shownLayout.test.ts.
import {
  findNode,
  isContainerType,
  type LayoutNode,
  type LayoutState
} from '../../../shared/layout'
import type { SectionsNode } from '../../../shared/layoutTypes/sections'
import type { TabsNode } from '../../../shared/layoutTypes/tabs'

/** A row of tabs whose nodes are all of type `N`. */
type Row<N extends LayoutNode> = Omit<TabsNode, 'tabs'> & { tabs: { title: string; node: N }[] }

export interface ShownLayout {
  /** The first row, with the second row of each of its tabs. */
  outer: Row<Row<SectionsNode>>
  /** The second row that is shown, and its deck. */
  inner?: Row<SectionsNode>
  deck?: SectionsNode
}

const isTabs = (node: LayoutNode): node is TabsNode => node.type === 'tabs'
const isDeck = (node: LayoutNode): node is SectionsNode =>
  node.type === 'sections' &&
  (node as SectionsNode).sections.every((s) => !isContainerType(s.node.type))
const isInner = (node: LayoutNode): node is Row<SectionsNode> =>
  isTabs(node) && node.tabs.every((t) => isDeck(t.node))
const isOuter = (node: LayoutNode): node is Row<Row<SectionsNode>> =>
  isTabs(node) && node.tabs.every((t) => isInner(t.node))

const selected = <N extends LayoutNode>(row: Row<N>): N | undefined =>
  row.tabs.find((t) => t.node.id === row.selectedId)?.node

/** The rows and the deck of a layout; null when it has another shape than the one shown (RWB-30). */
export function shownLayout({ root }: LayoutState): ShownLayout | null {
  if (!isOuter(root)) return null
  const inner = selected(root)
  return { outer: root, inner, deck: inner && selected(inner) }
}

/**
 * The `sections` nodes whose add section has focus in this window, each with the `focusedId` that the
 * node had when the add section got it (RWB-31).
 */
export type AddFocus = ReadonlyMap<string, string | null>

/** Without the nodes that are gone or whose `focusedId` has changed; `focus` itself if there are none. */
export function keepAddFocus(focus: AddFocus, layout: LayoutState): AddFocus {
  const kept = [...focus].filter(([id, focusedId]) => {
    const node = findNode(layout, id) as SectionsNode | undefined
    return node?.focusedId === focusedId
  })
  return kept.length === focus.size ? focus : new Map(kept)
}
