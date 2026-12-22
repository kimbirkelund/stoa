import { describe, it, expect } from 'vitest'
import {
  defaultKeymap,
  parseOrientation,
  chordOf,
  mergeKeymap,
  resolveCommand,
  stepSelection,
  activeTab,
  selectionAfterClose,
  reorderTarget,
  dropIndex,
  dropTarget,
  moveItem
} from './tabs'

// Unit tier (TDD): the pure tab-control rules — keymap and chords (RTC-8), orientation (RTC-9),
// stepping the selection (RTC-3, RTC-19), the active tab (RTC-6, RTC-7), selection after close
// (RTC-6) and reordering (RTC-14, RTC-15, RTC-19).
const key = (key: string, mods: Partial<Record<string, boolean>> = {}) => ({
  key,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...mods
})

describe('parseOrientation (RTC-9)', () => {
  it.each(['vertical', ' vertical ', 'vertical\n'])('returns vertical for %j', (raw) =>
    expect(parseOrientation(raw)).toBe('vertical')
  )

  it.each(['horizontal', '', 'Vertical', 'diagonal', undefined, null])(
    'returns horizontal for %j',
    (raw) => expect(parseOrientation(raw)).toBe('horizontal')
  )
})

describe('chordOf (RTC-8)', () => {
  it('uses the key alone without modifiers', () => {
    expect(chordOf(key('h'))).toBe('h')
    expect(chordOf(key('ArrowLeft'))).toBe('ArrowLeft')
  })

  it('maps a space to Space', () => {
    expect(chordOf(key(' '))).toBe('Space')
  })

  it('orders modifiers Ctrl, Alt, Shift, Meta', () => {
    expect(chordOf(key('x', { metaKey: true, shiftKey: true, altKey: true, ctrlKey: true }))).toBe(
      'Ctrl+Alt+Shift+Meta+x'
    )
    expect(chordOf(key('Delete', { shiftKey: true }))).toBe('Shift+Delete')
    expect(chordOf(key(' ', { ctrlKey: true }))).toBe('Ctrl+Space')
  })
})

describe('defaultKeymap (RTC-8)', () => {
  it('binds exactly one chord per command', () => {
    expect(defaultKeymap).toEqual({
      previousOuter: ['Shift+H'],
      nextOuter: ['Shift+L'],
      previousInner: ['Shift+J'],
      nextInner: ['Shift+K'],
      moveOuterPrevious: ['Ctrl+h'],
      moveOuterNext: ['Ctrl+l'],
      moveInnerPrevious: ['Ctrl+j'],
      moveInnerNext: ['Ctrl+k'],
      close: ['Delete'],
      add: ['Insert']
    })
  })
})

describe('mergeKeymap (RTC-8)', () => {
  it('returns the defaults without overrides', () => {
    expect(mergeKeymap()).toEqual(defaultKeymap)
    expect(mergeKeymap({})).toEqual(defaultKeymap)
  })

  it('replaces a command entirely and keeps the others', () => {
    const merged = mergeKeymap({ nextOuter: ['a'] })
    expect(merged.nextOuter).toEqual(['a'])
    expect(merged.previousOuter).toEqual(defaultKeymap.previousOuter)
  })

  it('keeps an empty array, which disables the command', () => {
    expect(mergeKeymap({ close: [] }).close).toEqual([])
  })

  it('ignores an undefined override', () => {
    expect(mergeKeymap({ add: undefined }).add).toEqual(defaultKeymap.add)
  })

  it('does not mutate the defaults', () => {
    mergeKeymap({ nextOuter: ['a'] })
    expect(defaultKeymap.nextOuter).toEqual(['Shift+L'])
  })
})

describe('resolveCommand (RTC-8)', () => {
  const keymap = mergeKeymap()

  it.each([
    ['Shift+H', 'previousOuter'],
    ['Shift+L', 'nextOuter'],
    ['Shift+J', 'previousInner'],
    ['Shift+K', 'nextInner'],
    ['Ctrl+h', 'moveOuterPrevious'],
    ['Ctrl+l', 'moveOuterNext'],
    ['Ctrl+j', 'moveInnerPrevious'],
    ['Ctrl+k', 'moveInnerNext'],
    ['Delete', 'close'],
    ['Insert', 'add']
  ])('resolves %s to %s', (chord, command) => expect(resolveCommand(keymap, chord)).toBe(command))

  it('matches modifiers exactly', () => {
    expect(resolveCommand(keymap, 'h')).toBeNull()
    expect(resolveCommand(keymap, 'Ctrl+H')).toBeNull()
    expect(resolveCommand(keymap, 'Ctrl+Shift+H')).toBeNull()
    expect(resolveCommand(keymap, 'Shift+Delete')).toBeNull()
  })

  it.each(['x', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter', 'Space', 'Shift+ArrowLeft'])(
    'returns null for the unbound chord %s',
    (chord) => expect(resolveCommand(keymap, chord)).toBeNull()
  )

  it('returns null for a disabled command', () => {
    expect(resolveCommand(mergeKeymap({ close: [] }), 'Delete')).toBeNull()
  })

  it('no longer resolves a replaced default', () => {
    const custom = mergeKeymap({ nextOuter: ['a'] })
    expect(resolveCommand(custom, 'a')).toBe('nextOuter')
    expect(resolveCommand(custom, 'Shift+L')).toBeNull()
  })

  it('resolves a chord with modifiers when bound', () => {
    expect(resolveCommand(mergeKeymap({ close: ['Ctrl+w'] }), 'Ctrl+w')).toBe('close')
  })
})

describe('stepSelection (RTC-3, RTC-19)', () => {
  const ids = ['a', 'b', 'c']

  it('returns the adjacent tab', () => {
    expect(stepSelection(ids, 'b', 1, false)).toBe('c')
    expect(stepSelection(ids, 'b', -1, false)).toBe('a')
  })

  it('stops at either end without wrap', () => {
    expect(stepSelection(ids, 'c', 1, false)).toBeNull()
    expect(stepSelection(ids, 'a', -1, false)).toBeNull()
  })

  it('continues from the other end with wrap', () => {
    expect(stepSelection(ids, 'c', 1, true)).toBe('a')
    expect(stepSelection(ids, 'a', -1, true)).toBe('c')
    expect(stepSelection(ids, 'a', 1, true)).toBe('b')
  })

  it.each([false, true])('returns null when no other tab exists (wrap %s)', (wrap) => {
    expect(stepSelection(['a'], 'a', 1, wrap)).toBeNull()
    expect(stepSelection(['a'], 'a', -1, wrap)).toBeNull()
    expect(stepSelection([], null, 1, wrap)).toBeNull()
  })

  it.each([false, true])('returns null without a selected tab in the row (wrap %s)', (wrap) => {
    expect(stepSelection(ids, null, 1, wrap)).toBeNull()
    expect(stepSelection(ids, 'x', 1, wrap)).toBeNull()
    expect(stepSelection(ids, 'x', -1, wrap)).toBeNull()
  })
})

describe('activeTab (RTC-6, RTC-7)', () => {
  const inner = [
    { id: 'i1', label: 'One' },
    { id: 'i2', label: 'Two' }
  ]

  it('is the selected inner tab when there are inner tabs', () => {
    expect(activeTab('o', 'i2', inner)).toEqual({ level: 'inner', id: 'i2' })
  })

  it('is the selected outer tab when there are no inner tabs', () => {
    expect(activeTab('o', null, [])).toEqual({ level: 'outer', id: 'o' })
    expect(activeTab('o', 'stale', [])).toEqual({ level: 'outer', id: 'o' })
  })

  it('is null when there are inner tabs but none is selected', () => {
    expect(activeTab('o', null, inner)).toBeNull()
    expect(activeTab('o', 'stale', inner)).toBeNull()
  })

  it('is null without a selected outer tab', () => {
    expect(activeTab(null, null, [])).toBeNull()
  })
})

describe('selectionAfterClose (RTC-6)', () => {
  it('picks the next tab', () => {
    expect(selectionAfterClose(['a', 'b', 'c'], 'a')).toBe('b')
    expect(selectionAfterClose(['a', 'b', 'c'], 'b')).toBe('c')
  })

  it('picks the previous tab when the last is closed', () => {
    expect(selectionAfterClose(['a', 'b', 'c'], 'c')).toBe('b')
  })

  it('picks nothing when the only tab is closed', () => {
    expect(selectionAfterClose(['a'], 'a')).toBeNull()
  })

  it('picks nothing for an unknown id', () => {
    expect(selectionAfterClose(['a', 'b'], 'z')).toBeNull()
    expect(selectionAfterClose([], 'a')).toBeNull()
  })
})

describe('reorderTarget (RTC-14, RTC-19)', () => {
  const ids = ['a', 'b', 'c']

  it('moves one place back or forward', () => {
    expect(reorderTarget(ids, 'b', 1, false)).toBe(2)
    expect(reorderTarget(ids, 'b', -1, false)).toBe(0)
  })

  it('returns null at either end without wrap', () => {
    expect(reorderTarget(ids, 'a', -1, false)).toBeNull()
    expect(reorderTarget(ids, 'c', 1, false)).toBeNull()
  })

  it('continues from the other end with wrap', () => {
    expect(reorderTarget(ids, 'a', -1, true)).toBe(2)
    expect(reorderTarget(ids, 'c', 1, true)).toBe(0)
  })

  it.each([false, true])('returns null in a single-item row (wrap %s)', (wrap) => {
    expect(reorderTarget(['a'], 'a', -1, wrap)).toBeNull()
    expect(reorderTarget(['a'], 'a', 1, wrap)).toBeNull()
  })

  it.each([false, true])('returns null for an unknown id and in an empty row (wrap %s)', (wrap) => {
    expect(reorderTarget(ids, 'x', 1, wrap)).toBeNull()
    expect(reorderTarget(ids, 'x', -1, wrap)).toBeNull()
    expect(reorderTarget([], 'a', 1, wrap)).toBeNull()
  })
})

describe('dropIndex (RTC-15)', () => {
  // Items along the row's axis: [0, 100), [100, 150), [150, 250); midpoints 50, 125, 200.
  const rects = [
    { start: 0, size: 100 },
    { start: 100, size: 50 },
    { start: 150, size: 100 }
  ]

  it('returns 0 for a pointer before the first item', () => {
    expect(dropIndex(rects, -20, 'horizontal')).toBe(0)
    expect(dropIndex(rects, 10, 'horizontal')).toBe(0)
  })

  it('returns the first item whose midpoint is past the pointer', () => {
    expect(dropIndex(rects, 60, 'horizontal')).toBe(1)
    expect(dropIndex(rects, 130, 'horizontal')).toBe(2)
  })

  it('returns the item count for a pointer after the last item', () => {
    expect(dropIndex(rects, 210, 'horizontal')).toBe(3)
    expect(dropIndex(rects, 400, 'horizontal')).toBe(3)
  })

  it('applies the same rule along a vertical row', () => {
    expect(dropIndex(rects, -5, 'vertical')).toBe(0)
    expect(dropIndex(rects, 60, 'vertical')).toBe(1)
    expect(dropIndex(rects, 300, 'vertical')).toBe(3)
  })

  it('returns 0 for an empty row', () => {
    expect(dropIndex([], 10, 'horizontal')).toBe(0)
  })

  it('handles a single-item row', () => {
    expect(dropIndex([{ start: 0, size: 100 }], 40, 'horizontal')).toBe(0)
    expect(dropIndex([{ start: 0, size: 100 }], 60, 'horizontal')).toBe(1)
  })
})

describe('moveItem (RTC-14, RTC-15)', () => {
  const ids = ['a', 'b', 'c']

  it('moves an item to the given index', () => {
    expect(moveItem(ids, 'a', 2)).toEqual(['b', 'c', 'a'])
    expect(moveItem(ids, 'c', 0)).toEqual(['c', 'a', 'b'])
    expect(moveItem(ids, 'b', 1)).toEqual(['a', 'b', 'c'])
  })

  it('returns a new array and leaves the input alone', () => {
    const result = moveItem(ids, 'a', 1)
    expect(result).not.toBe(ids)
    expect(ids).toEqual(['a', 'b', 'c'])
  })

  it('returns an unchanged copy for an unknown id', () => {
    const result = moveItem(ids, 'x', 0)
    expect(result).toEqual(ids)
    expect(result).not.toBe(ids)
  })

  it('handles an empty and a single-item row', () => {
    expect(moveItem([], 'a', 0)).toEqual([])
    expect(moveItem(['a'], 'a', 0)).toEqual(['a'])
  })

  it('clamps a negative index to the start', () => {
    expect(moveItem(ids, 'c', -1)).toEqual(['c', 'a', 'b'])
    expect(moveItem(ids, 'b', -10)).toEqual(['b', 'a', 'c'])
  })

  it('clamps a too-large index to the end', () => {
    expect(moveItem(ids, 'a', 3)).toEqual(['b', 'c', 'a'])
    expect(moveItem(ids, 'a', 99)).toEqual(['b', 'c', 'a'])
  })
})

describe('dropTarget (RTC-15)', () => {
  it('maps a gap past the dragged item to one less', () => {
    expect(dropTarget(2, 0)).toBe(1)
    expect(dropTarget(3, 0)).toBe(2)
  })

  it('keeps a gap before the dragged item', () => {
    expect(dropTarget(0, 2)).toBe(0)
    expect(dropTarget(1, 2)).toBe(1)
  })

  it('returns null for either gap beside the dragged item', () => {
    expect(dropTarget(1, 1)).toBeNull()
    expect(dropTarget(2, 1)).toBeNull()
  })

  // Composed with dropIndex over all items (the dragged one included) and moveItem.
  const ids = ['a', 'b', 'c']
  const rects = [
    { start: 0, size: 100 },
    { start: 100, size: 100 },
    { start: 200, size: 100 }
  ]
  const drop = (id: string, pointer: number): string[] | null => {
    const to = dropTarget(dropIndex(rects, pointer, 'horizontal'), ids.indexOf(id))
    return to === null ? null : moveItem(ids, id, to)
  }

  it('drags forwards into the gap between later items', () => {
    expect(drop('a', 160)).toEqual(['b', 'a', 'c'])
    expect(drop('a', 260)).toEqual(['b', 'c', 'a'])
  })

  it('drags backwards into the gap before earlier items', () => {
    expect(drop('c', 40)).toEqual(['c', 'a', 'b'])
    expect(drop('c', 140)).toEqual(['a', 'c', 'b'])
  })

  it('reports no move when dropped beside itself', () => {
    expect(drop('b', 60)).toBeNull()
    expect(drop('b', 140)).toBeNull()
  })
})
