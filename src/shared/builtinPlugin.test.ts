import { describe, expect, it } from 'vitest'
import { checkedHalves } from './builtinPlugin'

const manifest = { id: 'one', name: 'One', version: '1.0.0', apiVersion: 1, main: 'main.js' }

describe('checkedHalves', () => {
  it('returns the halves in order', () => {
    const [one, two] = [{ id: 'one' }, { id: 'two' }]
    const halves = checkedHalves([
      { manifest, half: one },
      { manifest: { ...manifest, id: 'two' }, half: two }
    ])
    expect(halves).toEqual([one, two])
    expect(halves[0]).toBe(one)
  })

  it('refuses a half whose id differs from the manifest, naming both (RPL-23)', () => {
    expect(() => checkedHalves([{ manifest, half: { id: 'other' } }])).toThrow(/"other".*"one"/)
  })

  it('refuses an invalid manifest (RPL-2)', () => {
    expect(() => checkedHalves([{ manifest: { id: 'one' }, half: { id: 'one' } }])).toThrow(
      /manifest/
    )
  })
})
