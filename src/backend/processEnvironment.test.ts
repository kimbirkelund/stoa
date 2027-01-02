import { describe, expect, it } from 'vitest'
import { buildProcessEnvironment, type ProcessEnvironmentInput } from './processEnvironment'

const build = (input: Partial<ProcessEnvironmentInput> = {}) =>
  buildProcessEnvironment({
    base: {},
    workspace: 'Work',
    nodeId: 'section-1',
    launcherDirectory: undefined,
    platform: 'linux',
    ...input
  })

describe('the workspace and the node', () => {
  it('sets both in a copy of the base environment (RPL-58)', () => {
    const base = { HOME: '/home/me', STOA_WORKSPACE: 'outer', STOA_NODE: 'outer', NONE: undefined }
    const before = { ...base }
    expect(build({ base })).toStrictEqual({
      HOME: '/home/me',
      STOA_WORKSPACE: 'Work',
      STOA_NODE: 'section-1'
    })
    expect(base).toStrictEqual(before)
  })

  it('leaves the workspace out when none is held, also one in the base (RPL-59)', () => {
    expect(build({ base: { STOA_WORKSPACE: 'outer' }, workspace: undefined })).toStrictEqual({
      STOA_NODE: 'section-1'
    })
  })
})

describe('PATH (RPL-60)', () => {
  it('is unchanged without a launcher directory', () => {
    expect(build({ base: { PATH: '/usr/bin:/bin' } }).PATH).toBe('/usr/bin:/bin')
    expect(build()).not.toHaveProperty('PATH')
  })

  it('starts with the launcher directory', () => {
    const launcherDirectory = '/opt/Stoa/resources/bin'
    expect(build({ base: { PATH: '/usr/bin:/bin' }, launcherDirectory }).PATH).toBe(
      '/opt/Stoa/resources/bin:/usr/bin:/bin'
    )
  })

  // An empty entry would stand for the working directory.
  it.each([{}, { PATH: '' }])('is only the launcher directory when the base has %o', (base) => {
    expect(build({ base, launcherDirectory: '/stoa/bin' }).PATH).toBe('/stoa/bin')
  })

  it('is found ignoring casing on Windows, and keeps its casing', () => {
    const base = { Path: 'C:\\Windows' }
    const environment = build({ base, launcherDirectory: 'C:\\Stoa\\bin', platform: 'win32' })
    expect(environment.Path).toBe('C:\\Stoa\\bin;C:\\Windows')
    expect(environment).not.toHaveProperty('PATH')
  })

  it('is another variable than Path elsewhere', () => {
    const environment = build({ base: { Path: 'x' }, launcherDirectory: '/stoa/bin' })
    expect(environment).toMatchObject({ Path: 'x', PATH: '/stoa/bin' })
  })
})
