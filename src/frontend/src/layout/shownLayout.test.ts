import { describe, expect, it } from 'vitest'
import { initialLayout, type LayoutNode, type LayoutState } from '../../../shared/layout'
import type { TabsNode } from '../../../shared/layoutTypes/tabs'
import { keepAddFocus, shownLayout } from './shownLayout'

const withRoot = (root: LayoutNode): LayoutState => ({ ...initialLayout(), root })
const root = () => initialLayout().root as TabsNode
const inner = () => root().tabs[0].node as TabsNode
const deck = (...types: string[]): LayoutNode =>
  ({
    type: 'sections',
    id: 'sections-9',
    sections: types.map((type) => ({
      title: type,
      width: null,
      pinned: false,
      node: { type, id: type }
    })),
    focusedId: null
  }) as LayoutNode
const row = (selectedId: string | null, ...nodes: LayoutNode[]): TabsNode => ({
  ...root(),
  tabs: nodes.map((node) => ({ title: node.id, node })),
  selectedId
})

describe('shownLayout', () => {
  it('finds the selected second row and its deck', () => {
    const shown = shownLayout(initialLayout())
    expect(shown?.outer.id).toBe('tabs-0')
    expect(shown?.inner?.id).toBe('tabs-1')
    expect(shown?.deck?.id).toBe('sections-2')
  })

  it('has no second row or deck where none is selected', () => {
    expect(shownLayout(withRoot(row(null)))).toMatchObject({ inner: undefined, deck: undefined })
    const emptyInner: TabsNode = { ...inner(), tabs: [], selectedId: null }
    const shown = shownLayout(withRoot(row(emptyInner.id, emptyInner)))
    expect(shown?.inner?.id).toBe('tabs-1')
    expect(shown?.deck).toBeUndefined()
  })

  it.each([
    ['a deck at the root', deck()],
    ['a section at the root', { type: 'terminal', id: 'terminal-1' }],
    ['a deck in the first row', row(null, deck())],
    ['a third row, also when it is not selected', row(null, row(null, row(null)))],
    ['a container in a deck', row(null, row(null, deck('terminal', 'tabs')))]
  ])('does not support %s (RWB-30)', (_what, node) => {
    expect(shownLayout(withRoot(node))).toBeNull()
  })
})

describe('keepAddFocus (RWB-31)', () => {
  it('keeps the node while its focusedId is the same', () => {
    const focus = new Map([['sections-2', 'placeholder-3']])
    expect(keepAddFocus(focus, initialLayout())).toBe(focus)
  })

  it('forgets a node whose focusedId has changed, and one that is gone', () => {
    const focus = new Map([
      ['sections-2', 'placeholder-4'],
      ['sections-7', null]
    ])
    expect(keepAddFocus(focus, initialLayout())).toEqual(new Map())
  })
})
