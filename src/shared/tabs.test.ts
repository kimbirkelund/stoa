import { describe, it, expect } from 'vitest'
import {
  defaultKeymap,
  parseOrientation,
  chordOf,
  mergeKeymap,
  resolveCommand,
  navigate,
  regionInDirection,
  selectionAfterClose,
  type Rect,
  type Region
} from './tabs'

// Unit tier (TDD): the pure tab-control rules — keymap and chords (RTC-8), orientation (RTC-9),
// focus movement along a row (RTC-3), between regions (RTC-5), and selection after close (RTC-6).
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
  it('binds the vim-style letters beside the arrows', () => {
    expect(defaultKeymap).toEqual({
      left: ['h', 'ArrowLeft'],
      down: ['j', 'ArrowDown'],
      up: ['k', 'ArrowUp'],
      right: ['l', 'ArrowRight'],
      first: ['Home'],
      last: ['End'],
      activate: ['Enter', 'Space'],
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
    const merged = mergeKeymap({ left: ['a'] })
    expect(merged.left).toEqual(['a'])
    expect(merged.right).toEqual(defaultKeymap.right)
  })

  it('keeps an empty array, which disables the command', () => {
    expect(mergeKeymap({ close: [] }).close).toEqual([])
  })

  it('ignores an undefined override', () => {
    expect(mergeKeymap({ add: undefined }).add).toEqual(defaultKeymap.add)
  })

  it('does not mutate the defaults', () => {
    mergeKeymap({ left: ['a'] })
    expect(defaultKeymap.left).toEqual(['h', 'ArrowLeft'])
  })
})

describe('resolveCommand (RTC-8)', () => {
  const keymap = mergeKeymap()

  it.each([
    ['h', 'left'],
    ['ArrowLeft', 'left'],
    ['l', 'right'],
    ['j', 'down'],
    ['k', 'up'],
    ['Home', 'first'],
    ['End', 'last'],
    ['Enter', 'activate'],
    ['Space', 'activate'],
    ['Delete', 'close'],
    ['Insert', 'add']
  ])('resolves %s to %s', (chord, command) => expect(resolveCommand(keymap, chord)).toBe(command))

  it('matches modifiers exactly', () => {
    expect(resolveCommand(keymap, 'Ctrl+h')).toBeNull()
    expect(resolveCommand(keymap, 'Shift+Delete')).toBeNull()
  })

  it('returns null for an unbound key', () => {
    expect(resolveCommand(keymap, 'x')).toBeNull()
  })

  it('returns null for a disabled command', () => {
    expect(resolveCommand(mergeKeymap({ close: [] }), 'Delete')).toBeNull()
  })

  it('no longer resolves a replaced default', () => {
    const custom = mergeKeymap({ left: ['a'] })
    expect(resolveCommand(custom, 'a')).toBe('left')
    expect(resolveCommand(custom, 'h')).toBeNull()
  })

  it('resolves a chord with modifiers when bound', () => {
    expect(resolveCommand(mergeKeymap({ close: ['Ctrl+w'] }), 'Ctrl+w')).toBe('close')
  })
})

describe('navigate (RTC-3, RTC-9)', () => {
  it('moves to the adjacent tab along a horizontal row', () => {
    expect(navigate('right', 'horizontal', 1, 3)).toEqual({ kind: 'tab', index: 2 })
    expect(navigate('left', 'horizontal', 1, 3)).toEqual({ kind: 'tab', index: 0 })
  })

  it('moves to the adjacent tab along a vertical row', () => {
    expect(navigate('down', 'vertical', 0, 3)).toEqual({ kind: 'tab', index: 1 })
    expect(navigate('up', 'vertical', 2, 3)).toEqual({ kind: 'tab', index: 1 })
  })

  it('leaves for a direction across the axis', () => {
    expect(navigate('up', 'horizontal', 1, 3)).toEqual({ kind: 'leave' })
    expect(navigate('down', 'horizontal', 1, 3)).toEqual({ kind: 'leave' })
    expect(navigate('left', 'vertical', 1, 3)).toEqual({ kind: 'leave' })
    expect(navigate('right', 'vertical', 1, 3)).toEqual({ kind: 'leave' })
  })

  it('leaves past either end without wrapping', () => {
    expect(navigate('left', 'horizontal', 0, 3)).toEqual({ kind: 'leave' })
    expect(navigate('right', 'horizontal', 2, 3)).toEqual({ kind: 'leave' })
    expect(navigate('up', 'vertical', 0, 3)).toEqual({ kind: 'leave' })
    expect(navigate('down', 'vertical', 2, 3)).toEqual({ kind: 'leave' })
  })

  it('leaves with no tabs', () => {
    expect(navigate('right', 'horizontal', 0, 0)).toEqual({ kind: 'leave' })
  })
})

describe('regionInDirection (RTC-5)', () => {
  const rect = (left: number, top: number, right: number, bottom: number): Rect => ({
    left,
    top,
    right,
    bottom
  })
  const region = (id: string, r: Rect): Region => ({ id, rect: r })

  // outer row on the left (as tall as its tabs), inner row on top of the panel to its right
  const outer = region('outer', rect(0, 0, 100, 60))
  const inner = region('inner', rect(100, 0, 500, 40))
  const panel = region('panel', rect(100, 40, 500, 400))

  it('returns the region lying in the direction', () => {
    expect(regionInDirection(outer.rect, [inner, panel], 'right')?.id).toBe('inner')
    expect(regionInDirection(inner.rect, [outer, panel], 'down')?.id).toBe('panel')
    expect(regionInDirection(panel.rect, [outer, inner], 'up')?.id).toBe('inner')
    expect(regionInDirection(inner.rect, [outer, panel], 'left')?.id).toBe('outer')
  })

  it('returns null when nothing lies in the direction', () => {
    expect(regionInDirection(outer.rect, [inner, panel], 'left')).toBeNull()
    expect(regionInDirection(panel.rect, [outer, inner], 'down')).toBeNull()
    expect(regionInDirection(inner.rect, [], 'up')).toBeNull()
  })

  it('ignores regions that overlap the source on the axis', () => {
    const a = rect(0, 0, 100, 100)
    expect(regionInDirection(a, [region('b', rect(50, 0, 150, 100))], 'right')).toBeNull()
  })

  it('tolerates one pixel of overlap', () => {
    const a = rect(0, 0, 100, 100)
    expect(regionInDirection(a, [region('b', rect(99, 0, 200, 100))], 'right')?.id).toBe('b')
    expect(regionInDirection(a, [region('b', rect(98.5, 0, 200, 100))], 'right')).toBeNull()
  })

  it('treats overlap within the tolerance as no gap, so the centre tie-break runs', () => {
    const a = rect(0, 100, 100, 200) // vertical centre 150
    const overlapping = region('overlapping', rect(99.5, 0, 200, 60)) // gap -0.5, centre 30
    const level = region('level', rect(100, 120, 200, 180)) // gap 0, centre 150
    expect(regionInDirection(a, [overlapping, level], 'right')?.id).toBe('level')
  })

  it('picks the panel from a stretched outer row (centre tie-break)', () => {
    const stretched = rect(0, 0, 100, 400)
    expect(regionInDirection(stretched, [inner, panel], 'right')?.id).toBe('panel')
  })

  it('picks the nearest region', () => {
    const a = rect(0, 0, 100, 100)
    const near = region('near', rect(110, 0, 200, 100))
    const far = region('far', rect(300, 0, 400, 100))
    expect(regionInDirection(a, [far, near], 'right')?.id).toBe('near')
  })

  it('breaks ties by centre distance on the other axis', () => {
    const a = rect(0, 100, 100, 200) // vertical centre 150
    const high = region('high', rect(100, 0, 200, 60)) // centre 30
    const level = region('level', rect(100, 120, 200, 180)) // centre 150
    expect(regionInDirection(a, [high, level], 'right')?.id).toBe('level')
    expect(regionInDirection(a, [level, high], 'right')?.id).toBe('level')
  })

  it('uses the horizontal centre for up and down', () => {
    const a = rect(100, 100, 200, 200) // horizontal centre 150
    const left = region('left', rect(0, 0, 60, 100)) // centre 30
    const mid = region('mid', rect(120, 0, 180, 100)) // centre 150
    expect(regionInDirection(a, [left, mid], 'up')?.id).toBe('mid')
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
