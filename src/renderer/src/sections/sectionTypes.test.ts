import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SectionType } from '@stoa/plugin-api/renderer'
import { SectionContents } from './sectionTypes'

// Unit tier: content that fails to dispose does not keep other content alive (RWB-18).
describe('SectionContents', () => {
  afterEach(() => vi.restoreAllMocks())

  it('disposes the others and notifies when one dispose throws', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const failure = new Error('cannot dispose')
    const disposed: string[] = []
    const type: SectionType = {
      id: 'some-type',
      label: 'some type',
      defaultWidth: 300,
      create: (sectionId) => ({
        render: () => null,
        dispose: () => {
          if (sectionId === 'bad') throw failure
          disposed.push(sectionId)
        }
      })
    }
    const contents = new SectionContents()
    for (const id of ['bad', 'good', 'other']) contents.get(id, type)
    const listener = vi.fn()
    contents.subscribe(listener)

    expect(() => contents.dispose('bad')).not.toThrow()
    expect(contents.peek('bad')).toBeUndefined()
    expect(listener).toHaveBeenCalledTimes(1)
    expect(logged).toHaveBeenCalledWith(expect.any(String), failure)

    contents.get('bad', type)
    contents.disposeAll()
    expect(disposed).toEqual(['good', 'other'])
    expect(contents.peek('bad')).toBeUndefined()
  })
})
