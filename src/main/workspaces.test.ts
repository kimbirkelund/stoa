import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rename, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { listWorkspaceNames, createWorkspace, readWorkspace, workspacesDir } from './workspaces'

// Storage layer over the app-managed config dir (RWS-1/3/4). Runs in the unit
// project (node) against a throwaway STOA_CONFIG_DIR.
let dir: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'stoa-'))
  process.env.STOA_CONFIG_DIR = dir
})

afterEach(async () => {
  delete process.env.STOA_CONFIG_DIR
  await rm(dir, { recursive: true, force: true })
})

describe('listWorkspaceNames', () => {
  it('is empty when nothing has been created', async () => {
    expect(await listWorkspaceNames()).toEqual([])
  })

  it('lists created workspaces, sorted', async () => {
    await createWorkspace('work')
    await createWorkspace('personal')
    expect(await listWorkspaceNames()).toEqual(['personal', 'work'])
  })
})

describe('createWorkspace', () => {
  it('persists an empty workspace and returns it (RWL-2)', async () => {
    const ws = await createWorkspace('work')
    expect(ws).toEqual({ name: 'work', projects: [] })
    expect(await readWorkspace('work')).toEqual(ws)
  })

  it('rejects a duplicate name case-insensitively (RWL-3)', async () => {
    await createWorkspace('work')
    await expect(createWorkspace('Work')).rejects.toThrow()
  })

  it('rejects an invalid name (RWL-4)', async () => {
    await expect(createWorkspace('1bad')).rejects.toThrow()
  })
})

describe('readWorkspace', () => {
  it('finds the workspace ignoring casing and returns its stored name (RWS-10)', async () => {
    const ws = await createWorkspace('Work')
    expect(await readWorkspace('wORK')).toEqual(ws)
  })

  it('takes the name from the file name, not from the content (RWS-3)', async () => {
    await createWorkspace('work')
    await rename(join(workspacesDir(), 'work.yaml'), join(workspacesDir(), 'moved.yaml'))
    expect(await readWorkspace('moved')).toEqual({ name: 'moved', projects: [] })
  })

  it('refuses a name that leads out of the directory (RWS-9)', async () => {
    await createWorkspace('work')
    await rename(join(workspacesDir(), 'work.yaml'), join(dir, 'work.yaml'))
    await expect(readWorkspace('../work')).rejects.toThrow('Invalid workspace name')
  })

  it('refuses an invalid name before it reads anything (RWS-9)', async () => {
    // Reading a file as the directory would fail with another error.
    await writeFile(workspacesDir(), '')
    await expect(readWorkspace('1bad')).rejects.toThrow('Invalid workspace name')
  })

  it('throws when the workspace does not exist (RWS-4)', async () => {
    await expect(readWorkspace('missing')).rejects.toThrow()
  })

  it('throws when the workspace file is corrupt (RWS-4)', async () => {
    await mkdir(workspacesDir(), { recursive: true })
    await writeFile(join(workspacesDir(), 'broken.yaml'), 'name: : :\n  - nope', 'utf8')
    await expect(readWorkspace('broken')).rejects.toThrow()
  })
})
