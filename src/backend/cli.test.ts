import { describe, it, expect } from 'vitest'
import {
  backgroundFromArgv,
  pluginDirsFromArgv,
  positionFromArgv,
  workspaceNameFromArgv
} from './cli'

// RWS-1: the workspace name comes from a `--workspace=<name>` argument. Parsing
// is pure so it can be unit-tested without launching Electron.
describe('workspaceNameFromArgv', () => {
  it('extracts the name from --workspace=<name>', () => {
    expect(workspaceNameFromArgv(['electron', 'entry.js', '--workspace=work'])).toBe('work')
  })

  it('ignores other Electron/Chromium flags', () => {
    expect(
      workspaceNameFromArgv(['electron', 'entry.js', '--user-data-dir=/tmp/x', '--workspace=work'])
    ).toBe('work')
  })

  it('returns null when no workspace argument is present', () => {
    expect(workspaceNameFromArgv(['electron', 'entry.js'])).toBeNull()
  })

  it('treats an empty value as absent', () => {
    expect(workspaceNameFromArgv(['electron', 'entry.js', '--workspace='])).toBeNull()
  })

  it('returns the first when given more than one', () => {
    expect(workspaceNameFromArgv(['--workspace=a', '--workspace=b'])).toBe('a')
  })
})

// RPL-32
describe('pluginDirsFromArgv', () => {
  it('returns the paths of both forms, in order', () => {
    expect(
      pluginDirsFromArgv(['electron', 'entry.js', '--plugin-dir', '/b', '--x', '--plugin-dir=a=1'])
    ).toEqual(['/b', 'a=1'])
  })

  it('returns none when no plugin directory is named', () => {
    expect(pluginDirsFromArgv(['electron', 'entry.js', '--workspace=work'])).toEqual([])
  })

  it('ignores an argument without a path', () => {
    expect(
      pluginDirsFromArgv(['--plugin-dir=', '--plugin-dir', '--workspace=work', '--plugin-dir'])
    ).toEqual([])
  })
})

// RSH-2
describe('backgroundFromArgv', () => {
  it('is true when --background is present', () => {
    expect(backgroundFromArgv(['electron', 'entry.js', '--background'])).toBe(true)
  })

  it('is false when --background is absent', () => {
    expect(backgroundFromArgv(['electron', 'entry.js'])).toBe(false)
  })

  it('finds it among other arguments', () => {
    const argv = ['electron', 'entry.js', '--workspace=work', '--background', '--plugin-dir', '/b']
    expect(backgroundFromArgv(argv)).toBe(true)
    expect(workspaceNameFromArgv(argv)).toBe('work')
    expect(pluginDirsFromArgv(argv)).toEqual(['/b'])
  })

  it('only matches the whole argument', () => {
    expect(backgroundFromArgv(['--background-color=red', '--workspace=--background'])).toBe(false)
  })
})

// RSH-3
describe('positionFromArgv', () => {
  it('extracts x and y from --position=x,y', () => {
    expect(positionFromArgv(['electron', 'entry.js', '--position=200,150'])).toEqual({
      x: 200,
      y: 150
    })
  })

  it('accepts negative values', () => {
    expect(positionFromArgv(['--position=-20000,100'])).toEqual({ x: -20000, y: 100 })
    expect(positionFromArgv(['--position=200,-150'])).toEqual({ x: 200, y: -150 })
    expect(positionFromArgv(['--position=-1,-2'])).toEqual({ x: -1, y: -2 })
  })

  it('returns the first when given more than one', () => {
    expect(positionFromArgv(['--position=1,2', '--position=3,4'])).toEqual({ x: 1, y: 2 })
  })

  it('skips a malformed argument before a valid one', () => {
    expect(positionFromArgv(['--position=left,top', '--position=3,4'])).toEqual({ x: 3, y: 4 })
  })

  it('reads -0 as 0', () => {
    expect(positionFromArgv(['--position=-0,100'])).toStrictEqual({ x: 0, y: 100 })
    expect(positionFromArgv(['--position=100,-0'])).toStrictEqual({ x: 100, y: 0 })
  })

  it('returns null when no position argument is present', () => {
    expect(positionFromArgv(['electron', 'entry.js'])).toBeNull()
  })

  it.each([
    '--position',
    '--position=',
    '--position=200',
    '--position=200,',
    '--position=,150',
    '--position=200,150,10',
    '--position=200.5,150',
    '--position=200,1e3',
    '--position=+200,150',
    '--position=--200,150',
    '--position=200, 150',
    '--position=0x10,150',
    '--position=left,top',
    '--position=200x150'
  ])('ignores the malformed %j', (argument) => {
    expect(positionFromArgv(['electron', 'entry.js', argument])).toBeNull()
  })
})
