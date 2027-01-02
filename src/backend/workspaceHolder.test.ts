import { chmod, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CommandRegistry } from './commands/registry'
import { ControlClient } from './controlClient'
import { findHolder } from './controlServer'
import { WorkspaceHolder } from './workspaceHolder'
import { createWorkspace, workspacesDir } from './workspaces'

// Each holder stands for a process. The endpoints are real, in a directory of the test.
const onWindows = process.platform === 'win32'
let root: string
let pipes: string
let cleanups: (() => unknown)[]

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'stoa-'))
  pipes = `\\\\.\\pipe\\stoa-test-${randomUUID()}`
  process.env.STOA_CONFIG_DIR = join(root, 'config')
  cleanups = []
})

afterEach(async () => {
  for (const cleanup of cleanups.reverse()) await cleanup()
  delete process.env.STOA_CONFIG_DIR
  await rm(root, { recursive: true, force: true })
  vi.restoreAllMocks()
})

function endpointOf(name: string): Promise<string> {
  if (name === 'unusable') return Promise.reject(new Error('The path is too long.'))
  const key = name.toLowerCase()
  return Promise.resolve(onWindows ? `${pipes}-${key}` : join(root, 'e', `${key}.sock`))
}

function startProcess() {
  const host = {
    endpointOf,
    windowsReady: Promise.resolve(),
    showWindow: vi.fn(),
    isReady: vi.fn(() => false),
    isQuitting: vi.fn(() => false),
    quit: vi.fn()
  }
  const registry = new CommandRegistry(() => undefined)
  const holder = new WorkspaceHolder(host, registry)
  cleanups.push(() => holder.end())
  return { holder, host, registry }
}

async function send(name: string, command: string): Promise<unknown> {
  const client = await ControlClient.connect(await endpointOf(name))
  try {
    return await client.request(command)
  } finally {
    client.close()
  }
}

const isHeld = async (name: string): Promise<boolean> => {
  const holder = await findHolder(await endpointOf(name))
  if (holder instanceof ControlClient) holder.close()
  return holder !== undefined
}

async function storeCorrupt(name: string): Promise<void> {
  await mkdir(workspacesDir(), { recursive: true })
  await writeFile(join(workspacesDir(), `${name}.yaml`), 'name: : :')
}

const empty = (name: string) => ({ name, projects: [] })

describe('opening', () => {
  it('holds the workspace named at startup, under its stored name (RWS-1, RCE-15)', async () => {
    await createWorkspace('Work')
    const { holder } = startProcess()
    expect(holder.heldName).toBeUndefined()
    expect(await holder.start('work')).toBe(true)
    expect(holder.heldName).toBe('Work')
    expect(await holder.current()).toEqual(empty('Work'))
    expect(await send('work', 'ping')).toMatchObject({ workspace: 'Work', pid: process.pid })
  })

  it('tells through its endpoint whether the window is ready for commands (RCE-30)', async () => {
    await createWorkspace('work')
    const { holder, host } = startProcess()
    await holder.open('work')
    expect(await send('work', 'ping')).toMatchObject({ ready: false })
    host.isReady.mockReturnValue(true)
    expect(await send('work', 'ping')).toMatchObject({ ready: true })
  })

  it('has no workspace and no endpoint when none was named (RCE-1)', async () => {
    await createWorkspace('work')
    const { holder } = startProcess()
    expect(await holder.start(null)).toBe(true)
    expect(await holder.current()).toBeNull()
    expect(holder.isDone).toBe(true)
  })

  it('gives the window the workspace that is held or being opened (RWS-11)', async () => {
    await createWorkspace('work')
    const { holder, host } = startProcess()
    const opening = holder.open('work')
    expect(await Promise.all([holder.current(), holder.current()])).toEqual([
      empty('work'),
      empty('work')
    ])
    await opening
    expect(await holder.current()).toEqual(empty('work'))
    expect(await holder.open('WORK')).toEqual(empty('work'))
    expect(host.showWindow).not.toHaveBeenCalled()
    expect(host.quit).not.toHaveBeenCalled()
  })

  it('never holds a second workspace (RWS-5)', async () => {
    await createWorkspace('work')
    await createWorkspace('home')
    const { holder } = startProcess()
    const [first, second] = await Promise.allSettled([holder.open('work'), holder.open('home')])
    expect([first.status, second.status]).toEqual(['fulfilled', 'rejected'])
    await expect(holder.create('new')).rejects.toThrow('already has the workspace "work" open')
    expect(await isHeld('home')).toBe(false)
    expect(await isHeld('new')).toBe(false)
  })

  it('goes on without a workspace, and lets it go, if its file is corrupt (RWS-13)', async () => {
    const log = vi.spyOn(console, 'error').mockReturnValue()
    await storeCorrupt('broken')
    await createWorkspace('work')
    const { holder } = startProcess()
    expect(await holder.start('broken')).toBe(true)
    expect(log).toHaveBeenCalledOnce()
    expect(await holder.current()).toBeNull()
    expect(await isHeld('broken')).toBe(false)
    expect(await holder.open('work')).toEqual(empty('work'))
  })
})

describe('a workspace that another process holds', () => {
  it('is shown there, and this process quits (RWS-7)', async () => {
    await createWorkspace('work')
    const [first, second, third] = [startProcess(), startProcess(), startProcess()]
    await first.holder.open('work')

    expect(await second.holder.start('work')).toBe(false)
    expect(first.host.showWindow).toHaveBeenCalledTimes(1)
    expect(second.host.quit).toHaveBeenCalledOnce()

    // From the launcher, and stored under a name that differs only in casing (RWS-14).
    expect(await third.holder.open('Work')).toBeNull()
    expect(first.host.showWindow).toHaveBeenCalledTimes(2)
    expect(third.host.quit).toHaveBeenCalledOnce()
    expect(first.host.quit).not.toHaveBeenCalled()
  })

  it('cannot be opened if that process is quitting (RWS-12, RCE-21)', async () => {
    await createWorkspace('work')
    const [first, second] = [startProcess(), startProcess()]
    await first.holder.open('work')
    first.host.isQuitting.mockReturnValue(true)
    await expect(second.holder.open('work')).rejects.toMatchObject({ code: 'quitting' })
    expect(first.host.showWindow).not.toHaveBeenCalled()
    expect(second.host.quit).not.toHaveBeenCalled()
    expect(await send('work', 'ping')).toMatchObject({ workspace: 'work' })
  })

  it('cannot be opened if that process goes away without an answer (RWS-12)', async () => {
    await createWorkspace('work')
    const [first, second] = [startProcess(), startProcess()]
    first.host.windowsReady = new Promise(() => {})
    await first.holder.open('work')
    const opening = expect(second.holder.open('work')).rejects.toThrow('closed')
    await vi.waitFor(() => expect(first.host.isQuitting).toHaveBeenCalled())
    await first.holder.end()
    await opening
    expect(second.host.quit).not.toHaveBeenCalled()
    // It is free now, so trying again opens it.
    expect(await second.holder.open('work')).toEqual(empty('work'))
  })
})

describe('creating (RWL-8)', () => {
  it('writes the workspace and holds it', async () => {
    const { holder } = startProcess()
    expect(await holder.create(' work ')).toEqual(empty('work'))
    expect(await readdir(workspacesDir())).toEqual(['work.yaml'])
    expect(await isHeld('work')).toBe(true)
  })

  it('writes nothing and switches if another process holds the name', async () => {
    const [first, second] = [startProcess(), startProcess()]
    await first.holder.create('work')
    await rm(join(workspacesDir(), 'work.yaml'))
    expect(await second.holder.create('Work')).toBeNull()
    expect(await readdir(workspacesDir())).toEqual([])
    expect(second.host.quit).toHaveBeenCalledOnce()
  })

  it('writes nothing if the endpoint cannot be bound', async () => {
    const { holder } = startProcess()
    await expect(holder.create('unusable')).rejects.toThrow('too long')
    await expect(readdir(workspacesDir())).rejects.toThrow('ENOENT')
  })

  it.skipIf(onWindows)('lets the name go if the write fails', async () => {
    await mkdir(workspacesDir(), { recursive: true })
    await chmod(workspacesDir(), 0o500)
    const { holder } = startProcess()
    await expect(holder.create('work')).rejects.toThrow('EACCES')
    expect(await isHeld('work')).toBe(false)
  })

  it('refuses a duplicate, also if another process holds it (RWL-3)', async () => {
    const [first, second] = [startProcess(), startProcess()]
    await first.holder.create('work')
    await expect(second.holder.create('Work')).rejects.toThrow('already exists')
    expect(second.host.quit).not.toHaveBeenCalled()
  })
})

describe('list (RWL-5)', () => {
  it('tells which workspaces other processes have open', async () => {
    for (const name of ['home', 'unusable', 'work']) await createWorkspace(name)
    const [first, second] = [startProcess(), startProcess()]
    await first.holder.open('work')
    expect(await second.holder.list()).toEqual([
      { name: 'home', open: false },
      { name: 'unusable', open: false },
      { name: 'work', open: true }
    ])
    expect(first.host.showWindow).not.toHaveBeenCalled()
    // Its own workspace is not open in another process.
    expect(await first.holder.list()).toContainEqual({ name: 'work', open: false })
  })
})

describe('commands', () => {
  it('are registered, and listed by the endpoint (RCM-14)', async () => {
    await createWorkspace('work')
    const { holder, registry } = startProcess()
    expect(registry.list()).toMatchObject(
      ['window.focus', 'workspace.close'].map((id) => ({
        id,
        scope: 'workspace',
        nodeTypes: [],
        params: [],
        runsIn: 'backend'
      }))
    )
    await holder.open('work')
    expect(await send('work', 'commands.list')).toEqual(registry.list())
  })

  it('shows the window only once windows can be opened', async () => {
    await createWorkspace('work')
    const { holder, host } = startProcess()
    let ready = (): void => {}
    host.windowsReady = new Promise((resolve) => (ready = resolve))
    await holder.open('work')
    const answer = send('work', 'window.focus')
    await vi.waitFor(() => expect(host.isQuitting).toHaveBeenCalled())
    expect(host.showWindow).not.toHaveBeenCalled()
    ready()
    expect(await answer).toBeNull()
    expect(host.showWindow).toHaveBeenCalledOnce()
  })

  it('answers workspace.close although the app then quits (RCE-17)', async () => {
    await createWorkspace('work')
    const { holder, host } = startProcess()
    await holder.open('work')
    host.quit.mockImplementation(() => void holder.end())
    expect(await send('work', 'workspace.close')).toBeNull()
    await vi.waitFor(() => expect(holder.isDone).toBe(true))
    expect(host.quit).toHaveBeenCalledOnce()
    expect(await isHeld('work')).toBe(false)
  })
})

describe('quitting', () => {
  it('lets go of a workspace that was still being opened (RCE-9)', async () => {
    await createWorkspace('work')
    const { holder } = startProcess()
    const opening = expect(holder.open('work')).rejects.toThrow('quitting')
    await holder.end()
    await opening
    expect(holder.isDone).toBe(true)
    expect(await isHeld('work')).toBe(false)
  })
})
