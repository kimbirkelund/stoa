import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { endpointAddress, resolveConfigDir } from './endpoint'

const configDir = '/home/me/.config/stoa'
const hash = createHash('sha256').update(configDir).digest('hex').slice(0, 8)

describe('endpointAddress (RCE-3)', () => {
  it.each([
    ['darwin', `/tmp/stoa-${hash}/work.sock`],
    ['linux', `/tmp/stoa-${hash}/work.sock`],
    ['win32', `\\\\.\\pipe\\stoa-${hash}-work`]
  ] as const)('gives the address on %s', (platform, address) => {
    expect(endpointAddress(configDir, 'work', platform)).toBe(address)
  })

  it('ignores the casing of the name', () => {
    expect(endpointAddress(configDir, 'My-Work_1', 'linux')).toBe(
      `/tmp/stoa-${hash}/my-work_1.sock`
    )
  })

  it('keeps configuration directories apart', () => {
    expect(endpointAddress('/other', 'work', 'linux')).not.toBe(
      endpointAddress(configDir, 'work', 'linux')
    )
  })
})

describe('endpointAddress with a long name (RCE-4)', () => {
  it.each([
    ['darwin', 103],
    ['linux', 107],
    ['win32', 256]
  ] as const)('on %s allows an address of %i bytes and no more', (platform, limit) => {
    const room = limit - endpointAddress(configDir, 'a', platform).length + 1
    expect(endpointAddress(configDir, 'a'.repeat(room), platform)).toHaveLength(limit)
    expect(() => endpointAddress(configDir, 'a'.repeat(room + 1), platform)).toThrow(/too long/)
  })
})

describe('resolveConfigDir (RCE-23)', () => {
  let dir: string

  beforeEach(async () => {
    dir = await realpath(await mkdtemp(join(tmpdir(), 'stoa-')))
    await mkdir(join(dir, 'real'))
    // A junction, because a symbolic link needs extra rights on Windows.
    await symlink(join(dir, 'real'), join(dir, 'link'), 'junction')
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('follows a symbolic link', async () => {
    expect(await resolveConfigDir(join(dir, 'link'))).toBe(join(dir, 'real'))
  })

  it('resolves the nearest existing parent of a directory that does not exist', async () => {
    expect(await resolveConfigDir(join(dir, 'link', 'a', 'b'))).toBe(join(dir, 'real', 'a', 'b'))
  })

  it('gives the same path once the directory exists', async () => {
    const config = join(dir, 'link', 'a', 'b')
    const before = await resolveConfigDir(config)
    await mkdir(config, { recursive: true })
    expect(await resolveConfigDir(config)).toBe(before)
  })

  it('makes a relative path absolute', async () => {
    const config = relative(process.cwd(), join(dir, 'link', 'a'))
    expect(await resolveConfigDir(config)).toBe(join(dir, 'real', 'a'))
  })

  it.skipIf(process.platform === 'win32')('rejects a path that leads through a file', async () => {
    await writeFile(join(dir, 'file'), '')
    await expect(resolveConfigDir(join(dir, 'file', 'a'))).rejects.toThrow('ENOTDIR')
  })
})
