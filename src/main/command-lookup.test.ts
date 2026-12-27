import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  assertDirectory,
  isExecutableFile,
  resolveCommand,
  type LookupContext
} from './command-lookup'

// RTM-3: a command that cannot be started is found out before spawning. The
// search is tested for both kinds of system on any of them, with a fake disk.
function posix(files: string[], env: LookupContext['env'] = {}): LookupContext {
  return { cwd: '/work', env, platform: 'linux', isExecutable: (file) => files.includes(file) }
}

function windows(files: string[], env: LookupContext['env'] = {}): LookupContext {
  const known = files.map((file) => file.toLowerCase())
  return {
    cwd: 'C:\\work',
    env,
    platform: 'win32',
    isExecutable: (file) => known.includes(file.toLowerCase())
  }
}

describe('resolveCommand on macOS and Linux', () => {
  it('takes an absolute path as it is', () => {
    expect(resolveCommand('/opt/tool', posix(['/opt/tool']))).toBe('/opt/tool')
  })

  it('resolves a path relative to the working directory', () => {
    const context = posix(['/work/bin/tool', '/tool'])
    expect(resolveCommand('./bin/tool', context)).toBe('/work/bin/tool')
    expect(resolveCommand('bin/tool', context)).toBe('/work/bin/tool')
    expect(resolveCommand('../tool', context)).toBe('/tool')
  })

  it('takes the first match for a name in PATH', () => {
    const context = posix(['/b/tool', '/c/tool'], { PATH: '/a:/b:/c' })
    expect(resolveCommand('tool', context)).toBe('/b/tool')
  })

  it('resolves relative and empty PATH entries against the working directory', () => {
    expect(resolveCommand('tool', posix(['/work/bin/tool'], { PATH: 'bin' }))).toBe(
      '/work/bin/tool'
    )
    expect(resolveCommand('tool', posix(['/work/tool'], { PATH: '/a:' }))).toBe('/work/tool')
  })

  it('searches the standard directories when there is no PATH', () => {
    expect(resolveCommand('sh', posix(['/bin/sh']))).toBe('/bin/sh')
  })

  it('does not find a name outside PATH, not even in the working directory', () => {
    const context = posix(['/work/tool'], { PATH: '/a' })
    expect(() => resolveCommand('tool', context)).toThrow('Command not found: tool')
  })

  it.each(['/opt/missing', './missing', 'missing', ''])('throws for "%s"', (command) => {
    expect(() => resolveCommand(command, posix([], { PATH: '/a' }))).toThrow(/Command not found/)
  })
})

describe('resolveCommand on Windows', () => {
  it('adds the extensions of PATHEXT, in order', () => {
    const files = ['C:\\bin\\tool.cmd', 'C:\\bin\\tool.exe']
    expect(resolveCommand('tool', windows(files, { PATH: 'C:\\bin' }))).toMatch(/tool\.exe$/i)
    expect(
      resolveCommand('tool', windows(files, { PATH: 'C:\\bin', PATHEXT: '.CMD;.EXE' }))
    ).toMatch(/tool\.cmd$/i)
  })

  it('takes a name that has such an extension as it is', () => {
    const context = windows(['C:\\bin\\pwsh.exe'], { PATH: 'C:\\bin' })
    expect(resolveCommand('pwsh.exe', context)).toBe('C:\\bin\\pwsh.exe')
  })

  it('adds an extension to a name with another one', () => {
    const context = windows(['C:\\bin\\tool.v2', 'C:\\bin\\tool.v2.exe'], { PATH: 'C:\\bin' })
    expect(resolveCommand('tool.v2', context)).toMatch(/tool\.v2\.exe$/i)
  })

  it('finds PATH and PATHEXT whatever their casing', () => {
    const context = windows(['C:\\bin\\tool.xyz'], { Path: 'C:\\bin', PathExt: '.XYZ' })
    expect(resolveCommand('tool', context)).toMatch(/^C:\\bin\\tool\.xyz$/i)
  })

  it('accepts quoted PATH entries', () => {
    const context = windows(['C:\\a b\\tool.exe'], { PATH: 'C:\\x;"C:\\a b"' })
    expect(resolveCommand('tool', context)).toMatch(/^C:\\a b\\tool\.exe$/i)
  })

  it('resolves absolute and relative paths, with either separator', () => {
    const context = windows(['C:\\work\\bin\\tool.exe', 'D:\\tool.exe'])
    expect(resolveCommand('bin\\tool', context)).toMatch(/^C:\\work\\bin\\tool\.exe$/i)
    expect(resolveCommand('./bin/tool.exe', context)).toBe('C:\\work\\bin\\tool.exe')
    expect(resolveCommand('D:\\tool.exe', context)).toBe('D:\\tool.exe')
  })

  it('throws when nothing matches', () => {
    const context = windows(['C:\\work\\tool.exe'], { PATH: 'C:\\bin;' })
    expect(() => resolveCommand('tool', context)).toThrow('Command not found: tool')
  })
})

describe('on disk', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'stoa-'))
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('isExecutableFile accepts a program, not a directory or a missing file', () => {
    expect(isExecutableFile(process.execPath)).toBe(true)
    expect(isExecutableFile(dir)).toBe(false)
    expect(isExecutableFile(join(dir, 'missing'))).toBe(false)
  })

  it.skipIf(process.platform === 'win32')(
    'isExecutableFile needs the executable bit on macOS and Linux',
    async () => {
      const file = join(dir, 'tool')
      await writeFile(file, '#!/bin/sh\n')
      await chmod(file, 0o644)
      expect(isExecutableFile(file)).toBe(false)
      await chmod(file, 0o755)
      expect(isExecutableFile(file)).toBe(true)
    }
  )

  it('assertDirectory accepts a directory, not a file or a missing one', async () => {
    const file = join(dir, 'file')
    await writeFile(file, '')
    await mkdir(join(dir, 'sub'))

    expect(() => assertDirectory(join(dir, 'sub'))).not.toThrow()
    expect(() => assertDirectory(file)).toThrow(`Working directory not found: ${file}`)
    expect(() => assertDirectory(join(dir, 'missing'))).toThrow(/Working directory not found/)
  })
})
