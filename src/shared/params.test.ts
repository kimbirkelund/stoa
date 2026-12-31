import { describe, it, expect } from 'vitest'
import { validateArgs, type ParamSpec } from './params'

// Unit tier (TDD): arguments that do not match an operation's parameters are refused (RWB-26).
const params: ParamSpec[] = [
  { name: 'child', type: 'string', required: true, description: 'A child.' },
  { name: 'index', type: 'number', required: false, description: 'An index.' },
  { name: 'pinned', type: 'boolean', required: false, description: 'A state.' }
]

describe('validateArgs (RWB-26)', () => {
  it('accepts arguments of the declared types', () => {
    const args = { child: 'a', index: 0, pinned: false }
    expect(validateArgs(params, args)).toEqual({ ok: true, args })
  })

  it('accepts a missing optional argument, and leaves out an undefined one', () => {
    expect(validateArgs(params, { child: 'a' })).toEqual({ ok: true, args: { child: 'a' } })
    const result = validateArgs(params, { child: 'a', index: undefined })
    expect(result).toStrictEqual({ ok: true, args: { child: 'a' } })
  })

  it.each([
    ['a missing required argument', {}, 'child'],
    ['an undefined required argument', { child: undefined }, 'child'],
    ['a wrong type', { child: 1 }, 'child'],
    ['null', { child: 'a', index: null }, 'index'],
    ['a number in a string', { child: 'a', index: '1' }, 'index'],
    ['a number that is not finite', { child: 'a', index: NaN }, 'index'],
    ['an argument that is not declared', { child: 'a', other: 1 }, 'other'],
    ['an argument named as a built-in property', { child: 'a', toString: 'b' }, 'toString']
  ])('refuses %s, and names it', (_case, args, name) => {
    expect(validateArgs(params, args)).toEqual({
      ok: false,
      message: expect.stringContaining(`"${name}"`) as string
    })
  })

  it('does not take an inherited property for an argument', () => {
    const inherited: ParamSpec[] = [
      { name: 'toString', type: 'string', required: true, description: 'Odd.' }
    ]
    expect(validateArgs(inherited, {}).ok).toBe(false)
  })

  it.each([undefined, null, 'child', ['a']])('refuses %j in place of the arguments', (args) => {
    expect(validateArgs(params, args).ok).toBe(false)
  })
})
