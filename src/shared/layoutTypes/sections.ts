// The layout type `sections`: a deck of sections, each with a title, a width and a pinned state, of which
// one is focused (RWB-21). Adding, removing, focusing, moving, resizing and pinning sections (RWB-7,
// RWB-9, RWB-10, RWB-32). Unit-tested in sections.test.ts. Self-contained: imports only types.
import type { LayoutNode, LayoutTypeDef, Refusal } from '../layout'
import type { ParamSpec } from '../params'

export interface SectionEntry {
  title: string
  /** Null for the default width of the section's type. */
  width: number | null
  pinned: boolean
  node: LayoutNode
}

export interface SectionsNode extends LayoutNode {
  type: 'sections'
  sections: SectionEntry[]
  /** The id of the focused child. */
  focusedId: string | null
}

const childParam: ParamSpec = {
  name: 'child',
  type: 'string',
  required: true,
  description: 'The id of the section.'
}

const indexOf = (node: SectionsNode, child: string) =>
  node.sections.findIndex((s) => s.node.id === child)

const notASection = (node: SectionsNode, child: string): Refusal => ({
  refused: `"${child}" is not a section of "${node.id}".`
})

/** Focuses the section `delta` places from the focused one; changes nothing if there is none. */
function focusRelative(node: SectionsNode, delta: -1 | 1): SectionsNode {
  const from = node.sections.findIndex((s) => s.node.id === node.focusedId)
  const target = from < 0 ? undefined : node.sections[from + delta]
  return target ? { ...node, focusedId: target.node.id } : node
}

function changeEntry<K extends 'width' | 'pinned'>(
  node: SectionsNode,
  child: string,
  key: K,
  value: SectionEntry[K]
): SectionsNode | Refusal {
  const index = indexOf(node, child)
  if (index < 0) return notASection(node, child)
  if (node.sections[index][key] === value) return node
  return {
    ...node,
    sections: node.sections.map((s) => (s.node.id === child ? { ...s, [key]: value } : s))
  }
}

/** Ends as the id does: `Section 5` for `terminal-5`. */
function defaultTitle({ type, id }: LayoutNode): string {
  const prefix = `${type}-`
  return `Section ${id.startsWith(prefix) ? id.slice(prefix.length) : id}`
}

export const sectionsType: LayoutTypeDef<SectionsNode> = {
  type: 'sections',

  children: (node) => node.sections.map((s) => s.node),

  replaceChild: (node, child) => ({
    ...node,
    sections: node.sections.map((s) => (s.node.id === child.id ? { ...s, node: child } : s))
  }),

  /** A deck without sections. */
  create: (ctx) => ({ type: 'sections', id: ctx.id, sections: [], focusedId: null }),

  operations: {
    focus: {
      description: 'Make a section the focused one.',
      params: [childParam],
      apply(node, { child }: { child: string }) {
        if (indexOf(node, child) < 0) return notASection(node, child)
        return node.focusedId === child ? node : { ...node, focusedId: child }
      }
    },

    focusPrevious: {
      description: 'Make the section before the focused one the focused one.',
      params: [],
      apply: (node) => focusRelative(node, -1)
    },

    focusNext: {
      description: 'Make the section after the focused one the focused one.',
      params: [],
      apply: (node) => focusRelative(node, 1)
    },

    add: {
      description: 'Append a section and make it the focused one.',
      params: [
        {
          name: 'type',
          type: 'string',
          required: true,
          description: 'The id of the section type.'
        },
        {
          name: 'width',
          type: 'number',
          required: false,
          description: 'The width in px; without it, the default width of the section type.'
        },
        {
          name: 'id',
          type: 'string',
          required: false,
          description: 'The id of the section; without it, a new one is given out.'
        }
      ],
      apply(node, { type, width, id }: { type: string; width?: number; id?: string }, ctx) {
        const section = ctx.createSection(type, id)
        const added: SectionEntry = {
          title: defaultTitle(section),
          width: width ?? null,
          pinned: false,
          node: section
        }
        return { ...node, sections: [...node.sections, added], focusedId: section.id }
      }
    },

    remove: {
      description: 'Remove a section.',
      params: [childParam],
      apply(node, { child }: { child: string }) {
        const index = indexOf(node, child)
        if (index < 0) return notASection(node, child)
        const sections = node.sections.filter((_, i) => i !== index)
        // The section now at the removed one's place is the next one.
        const neighbour = sections[index] ?? sections[index - 1]
        const focusedId = node.focusedId === child ? (neighbour?.node.id ?? null) : node.focusedId
        return { ...node, sections, focusedId }
      }
    },

    move: {
      description: 'Move a section within its deck.',
      params: [
        childParam,
        {
          name: 'index',
          type: 'number',
          required: true,
          description:
            'The place in the deck to move the section to, from 0; the nearest one if outside.'
        }
      ],
      apply(node, { child, index }: { child: string; index: number }) {
        const from = indexOf(node, child)
        if (from < 0) return notASection(node, child)
        const sections = node.sections.filter((_, i) => i !== from)
        sections.splice(Math.max(index, 0), 0, node.sections[from])
        return sections[from] === node.sections[from] ? node : { ...node, sections }
      }
    },

    resize: {
      description: "Change a section's width.",
      params: [
        childParam,
        { name: 'width', type: 'number', required: true, description: 'The new width in px.' }
      ],
      apply: (node, { child, width }: { child: string; width: number }) =>
        changeEntry(node, child, 'width', width)
    },

    pin: {
      description: 'Pin or unpin a section.',
      params: [
        childParam,
        {
          name: 'pinned',
          type: 'boolean',
          required: true,
          description: 'True to pin the section, false to unpin it.'
        }
      ],
      apply: (node, { child, pinned }: { child: string; pinned: boolean }) =>
        changeEntry(node, child, 'pinned', pinned)
    }
  }
}
