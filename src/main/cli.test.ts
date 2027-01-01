import { describe, it, expect } from 'vitest'
import { backgroundFromArgv, pluginDirsFromArgv, workspaceNameFromArgv } from './cli'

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
