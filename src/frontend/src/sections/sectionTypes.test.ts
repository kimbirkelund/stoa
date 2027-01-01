import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SectionContent, SectionType } from '@stoa/plugin-api/frontend'
import { SectionContents } from './sectionTypes'

const context = { remove: () => {} }
// Only passed on, so it needs no page.
const container = {} as HTMLElement

/** A type that records the calls on its content; `failing` names calls that throw. */
function recordingType(calls: string[], failing: Record<string, Error> = {}): SectionType {
  return {
    id: 'some-type',
    label: 'some type',
    defaultWidth: 300,
    create: (sectionId) => {
      const record = (call: string) => (): void => {
        const name = `${call} ${sectionId}`
        calls.push(name)
        if (name in failing) throw failing[name]
      }
      return { attach: record('attach'), detach: record('detach'), dispose: record('dispose') }
    }
  }
}

describe('SectionContents', () => {
  afterEach(() => vi.restoreAllMocks())

  // Content that fails to dispose does not keep other content alive (RWB-18).
  it('disposes the others and notifies when one dispose throws', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const failure = new Error('cannot dispose')
    const calls: string[] = []
    const type = recordingType(calls, { 'dispose bad': failure })
    const contents = new SectionContents()
    for (const id of ['bad', 'good', 'other']) contents.get(id, type, context)
    const listener = vi.fn()
    contents.subscribe(listener)

    expect(() => contents.dispose('bad')).not.toThrow()
    expect(contents.peek('bad')).toBeUndefined()
    expect(listener).toHaveBeenCalledTimes(1)
    expect(logged).toHaveBeenCalledWith(expect.any(String), failure)

    contents.disposeAll()
    expect(calls).toEqual(['dispose bad', 'dispose good', 'dispose other'])
  })

  it.each([
    [
      'throws',
      () => {
        throw new Error('cannot create')
      }
    ],
    ['returns nothing', () => undefined as unknown as SectionContent]
  ])('keeps stand-in content when create %s, and does not try again', (_what, fail) => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const create = vi.fn<SectionType['create']>(fail)
    const type: SectionType = { id: 'bad', label: 'bad', defaultWidth: 300, create }
    const contents = new SectionContents()
    const content = contents.get('one', type, context)
    expect(contents.peek('one')).toBe(content)
    expect(contents.get('one', type, context)).toBe(content)
    expect(create).toHaveBeenCalledOnce()
    expect(logged).toHaveBeenCalledOnce()
    contents.dispose('one')
    expect(contents.peek('one')).toBeUndefined()
  })

  it('attaches and detaches the same content repeatedly (RPL-8)', () => {
    const calls: string[] = []
    const contents = new SectionContents()
    const content = contents.get('one', recordingType(calls), context)
    contents.attach('one', content, container)()
    contents.attach('one', content, container)()
    expect(calls).toEqual(['attach one', 'detach one', 'attach one', 'detach one'])
  })

  it('detaches attached content before disposing it, and calls nothing after (RPL-9)', () => {
    const calls: string[] = []
    const contents = new SectionContents()
    const content = contents.get('one', recordingType(calls), context)
    const detach = contents.attach('one', content, container)
    contents.dispose('one')
    detach()
    contents.attach('one', content, container)()
    contents.dispose('one')
    expect(calls).toEqual(['attach one', 'detach one', 'dispose one'])
  })

  it('logs a failing attach or detach, and still disposes', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const calls: string[] = []
    const [first, second] = [new Error('cannot attach'), new Error('cannot detach')]
    const type = recordingType(calls, { 'attach one': first, 'detach one': second })
    const contents = new SectionContents()
    contents.attach('one', contents.get('one', type, context), container)
    contents.dispose('one')
    expect(calls).toEqual(['attach one', 'detach one', 'dispose one'])
    expect(logged).toHaveBeenCalledWith(expect.any(String), first)
    expect(logged).toHaveBeenCalledWith(expect.any(String), second)
  })
})
