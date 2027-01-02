import { describe, expect, it } from 'vitest'
import { appArguments, appEnvironment } from './startApp'

describe('appArguments', () => {
  const open = { command: 'workspaces open', name: 'WORK', background: false, appArgs: [] } as const

  it('names the workspace as it is stored (RCL-19)', () => {
    expect(appArguments('Work', open, {})).toEqual(['--workspace=Work'])
  })

  it('passes on the flags as given, then the arguments of the app in order (RCL-22)', () => {
    const invocation = {
      ...open,
      background: true,
      position: '--position=-0,20',
      appArgs: ['--b', '--a=1', 'c d', '--b']
    }
    expect(appArguments('Work', invocation, {})).toEqual([
      '--workspace=Work',
      '--background',
      '--position=-0,20',
      '--b',
      '--a=1',
      'c d',
      '--b'
    ])
  })

  it('puts the path of the app first where it is set (RCL-24)', () => {
    expect(appArguments('Work', open, { STOA_APP_PATH: '/repo' })).toEqual([
      '/repo',
      '--workspace=Work'
    ])
    expect(appArguments('Work', open, { STOA_APP_PATH: '' })).toEqual(['--workspace=Work'])
  })
})

describe('appEnvironment (RCL-23)', () => {
  it('is that of the client, except for what Electron would take from it', () => {
    const own = {
      PATH: '/bin',
      STOA_CONFIG_DIR: '/c',
      ELECTRON_RUN_AS_NODE: '1',
      ELECTRON_RENDERER_URL: 'http://localhost:5173'
    }
    const before = { ...own }
    expect(appEnvironment(own)).toStrictEqual({
      PATH: '/bin',
      STOA_CONFIG_DIR: '/c',
      ELECTRON_NO_ATTACH_CONSOLE: '1'
    })
    expect(own).toEqual(before)
  })
})
