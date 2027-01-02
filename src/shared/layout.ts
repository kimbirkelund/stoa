// The layout of a workspace: a tree of typed nodes (RWB-20) that changes only through operations
// (RWB-25, RWB-26). Pure, and shared by the backend, which owns the layout, and the frontend,
// which predicts its own operations on a mirror (RWB-27, RWB-28). What a node holds and which
// operations it has is defined by its layout type; nothing below the table of types knows one.
// Unit-tested in layout.test.ts; no DOM, no React.
import { sectionsType, type SectionsNode } from './layoutTypes/sections'
import { tabsType, type NewTab, type TabsNode } from './layoutTypes/tabs'
import { validateArgs, type Args, type ParamSpec } from './params'

/** A node is JSON. Its layout type defines the rest of it; a section has nothing else. */
export interface LayoutNode {
  type: string
  id: string
}

export interface LayoutState {
  root: LayoutNode
  /** The number of the next id that is given out. */
  nextId: number
  /** Every id that a node has or had, given out or given: none is used again (RWB-23). */
  usedIds: string[]
}

/** Why an operation was not carried out. */
export interface Refusal {
  refused: string
}

/** What an operation gets from the host. A refused id or type ends the operation. */
export interface OperationContext {
  /** A new node of any type, with the given id or else a new one. */
  create(type: string, props: Record<string, unknown>, id?: string): LayoutNode
  /** A new section, with the given id or else a new one; refused for the type of a container. */
  createSection(type: string, id?: string): LayoutNode
}

export interface CreateContext extends OperationContext {
  /** The id of the node to create. */
  id: string
}

// `apply` and the functions below are declared as methods, so that a definition can name the node
// and the arguments it takes. The host calls them only with nodes of the type and checked arguments.
export interface OperationDef<N extends LayoutNode = LayoutNode> {
  /** What the operation does, in a sentence. */
  description: string
  params: readonly ParamSpec[]
  /** The changed node, `node` itself when nothing changes, or a refusal. Pure. */
  apply(node: N, args: Args, ctx: OperationContext): N | Refusal
}

/** All there is to a type of container. A definition imports nothing from the host but types. */
export interface LayoutTypeDef<N extends LayoutNode = LayoutNode> {
  type: string
  children(node: N): readonly LayoutNode[]
  /** `node` with `child` in place of the child that has its id. */
  replaceChild(node: N, child: LayoutNode): N
  create(ctx: CreateContext, props: Record<string, unknown>): N
  operations: Readonly<Record<string, OperationDef<N>>>
}

/** An operation as it travels: the id of the node it acts on, its name and its arguments. */
export interface Envelope {
  node: string
  op: string
  args: Record<string, unknown>
}

/** Checks what may come from another process; `apply` checks the arguments against the operation. */
function isEnvelope(value: unknown): value is Envelope {
  if (typeof value !== 'object' || value === null) return false
  const { node, op } = value as Record<string, unknown>
  return typeof node === 'string' && typeof op === 'string'
}

export interface ApplyContext {
  /** Makes the id for number `n`. Only the backend has it (RWB-23). */
  newId?: (type: string, n: number) => string
}

/** For the owner of the layout. */
export const ownerContext: ApplyContext = { newId: (type, n) => `${type}-${n}` }
/** For a mirror, which cannot carry out an operation that needs a new id. */
export const mirrorContext: ApplyContext = {}

export type ApplyResult =
  /** `created` is the id of the node that the operation added to the node it names (RWB-33). */
  | { ok: true; state: LayoutState; created?: string }
  | { ok: false; reason: 'refused'; message: string }
  | { ok: false; reason: 'not-predictable' }

/** The layout types by their id. */
export const LAYOUT_TYPES: ReadonlyMap<string, LayoutTypeDef> = new Map(
  [tabsType, sectionsType].map((def): [string, LayoutTypeDef] => [def.type, def])
)

/** Whether nodes of the type are containers. No section type can have its id (RPL-57). */
export const isContainerType = (type: string): boolean => LAYOUT_TYPES.has(type)

const childrenOf = (node: LayoutNode): readonly LayoutNode[] =>
  LAYOUT_TYPES.get(node.type)?.children(node) ?? []

/** The nodes from `node` down to the one with `id`, both included; undefined if there is none. */
function pathTo(node: LayoutNode, id: string): LayoutNode[] | undefined {
  if (node.id === id) return [node]
  for (const child of childrenOf(node)) {
    const path = pathTo(child, id)
    if (path) return [node, ...path]
  }
  return undefined
}

export function findNode(state: LayoutState, id: string): LayoutNode | undefined {
  return pathTo(state.root, id)?.at(-1)
}

const allNodes = (node: LayoutNode): LayoutNode[] => [node, ...childrenOf(node).flatMap(allNodes)]

const sectionIds = (state: LayoutState): string[] =>
  allNodes(state.root)
    .filter((node) => !LAYOUT_TYPES.has(node.type))
    .map((node) => node.id)

/** The ids of the sections anywhere in `prev` that are nowhere in `next` (RWB-18). */
export function removedSectionIds(prev: LayoutState, next: LayoutState): string[] {
  const left = new Set(sectionIds(next))
  return sectionIds(prev).filter((id) => !left.has(id))
}

/** Ends an operation from inside the context it was given; never leaves `apply`. */
class Stop extends Error {
  constructor(readonly result: ApplyResult & { ok: false }) {
    super()
  }
}

const refuse = (message: string) => ({ ok: false, reason: 'refused', message }) as const

const GIVEN_ID_PATTERN = /^[a-zA-Z][a-zA-Z0-9_-]*$/

/** The context for one operation on `state`, and what it leaves of the ids. */
function operationContext(state: LayoutState, { newId }: ApplyContext) {
  const usedIds = new Set(state.usedIds)
  let nextId = state.nextId

  const claimId = (type: string, given?: string): string => {
    let id: string
    if (given === undefined) {
      if (!newId) throw new Stop({ ok: false, reason: 'not-predictable' })
      do id = newId(type, nextId++)
      while (usedIds.has(id))
    } else {
      if (!GIVEN_ID_PATTERN.test(given)) throw new Stop(refuse(`"${given}" is not a valid id.`))
      if (usedIds.has(given)) throw new Stop(refuse(`The id "${given}" is or was in use.`))
      id = given
    }
    usedIds.add(id)
    return id
  }

  const ctx: OperationContext = {
    create(type, props, given) {
      const id = claimId(type, given)
      return LAYOUT_TYPES.get(type)?.create({ ...ctx, id }, props) ?? { type, id }
    },
    createSection(type, given) {
      if (LAYOUT_TYPES.has(type)) throw new Stop(refuse(`"${type}" is not a section type.`))
      return { type, id: claimId(type, given) }
    }
  }
  return { ctx, ids: () => ({ nextId, usedIds: [...usedIds] }) }
}

/** The id of the child that `after` has and `before` has not; undefined if there is none. */
function addedChildId(before: LayoutNode, after: LayoutNode): string | undefined {
  const ids = new Set(childrenOf(before).map((child) => child.id))
  return childrenOf(after).find((child) => !ids.has(child.id))?.id
}

/**
 * Carries out an operation on the node it names, wherever that is in the tree. The result has
 * `state` itself when nothing changes.
 */
export function apply(state: LayoutState, envelope: Envelope, context: ApplyContext): ApplyResult {
  if (!isEnvelope(envelope))
    return refuse('An operation is an object with the strings "node" and "op".')

  const path = pathTo(state.root, envelope.node)
  const node = path?.pop()
  if (!path || !node) return refuse(`There is no node "${envelope.node}".`)

  const operations = LAYOUT_TYPES.get(node.type)?.operations ?? {}
  if (!Object.hasOwn(operations, envelope.op)) {
    return refuse(`A node of type "${node.type}" has no operation "${envelope.op}".`)
  }
  const operation = operations[envelope.op]
  const validation = validateArgs(operation.params, envelope.args)
  if (!validation.ok) return refuse(validation.message)

  const { ctx, ids } = operationContext(state, context)
  let changed: LayoutNode | Refusal
  try {
    changed = operation.apply(node, validation.args, ctx)
  } catch (error) {
    if (error instanceof Stop) return error.result
    throw error
  }
  if ('refused' in changed) return refuse(changed.refused)
  if (changed === node) return { ok: true, state }

  const root = path.reduceRight(
    (child, parent) => LAYOUT_TYPES.get(parent.type)!.replaceChild(parent, child),
    changed
  )
  const created = addedChildId(node, changed)
  return {
    ok: true,
    state: { root, ...ids() },
    ...(created !== undefined && { created })
  }
}

/**
 * The mirror of a window: the backend's state with the window's operations that it does not
 * yet acknowledge applied again, in order (RWB-27). `pending` in the result leaves out those that
 * are now refused, as when their node is gone. One that cannot be predicted stays, without effect.
 */
export function reconcile<P extends Envelope>(
  backendState: LayoutState,
  pending: readonly P[]
): { state: LayoutState; pending: P[] } {
  let state = backendState
  const left = pending.filter((envelope) => {
    const result = apply(state, envelope, mirrorContext)
    if (result.ok) state = result.state
    return result.ok || result.reason === 'not-predictable'
  })
  return { state, pending: left }
}

/** The type of the initial sections (RWB-11), and their width. */
export const PLACEHOLDER_TYPE_ID = 'placeholder'
export const PLACEHOLDER_WIDTH = 320

/** The layout of a newly started process, with the same ids every time (RWB-11, RWB-23). */
export function initialLayout(): LayoutState {
  const newInnerTab: NewTab = { titlePrefix: 'Tab', type: 'sections', props: {} }
  const placeholder = (n: number) => ({
    title: `Section ${n}`,
    width: PLACEHOLDER_WIDTH,
    pinned: false,
    node: { type: PLACEHOLDER_TYPE_ID, id: `${PLACEHOLDER_TYPE_ID}-${n}` }
  })
  const deck: SectionsNode = {
    type: 'sections',
    id: 'sections-2',
    sections: [placeholder(3), placeholder(4)],
    focusedId: `${PLACEHOLDER_TYPE_ID}-3`
  }
  const inner: TabsNode = {
    type: 'tabs',
    id: 'tabs-1',
    tabs: [{ title: 'Tab 2', node: deck }],
    selectedId: deck.id,
    newTab: newInnerTab
  }
  const root: TabsNode = {
    type: 'tabs',
    id: 'tabs-0',
    tabs: [{ title: 'Project 1', node: inner }],
    selectedId: inner.id,
    newTab: { titlePrefix: 'Project', type: 'tabs', props: { newTab: newInnerTab } }
  }
  const usedIds = allNodes(root).map((node) => node.id)
  return { root, nextId: 5, usedIds }
}
