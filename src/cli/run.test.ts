import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { createServer, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CommandRegistry, type CommandHandler } from '../backend/commands/registry'
import { ControlClient } from '../backend/controlClient'
import { claim, type ControlServer } from '../backend/controlServer'
import { createWorkspace, workspacesDir } from '../backend/workspaces'
import type { CommandDef } from '../shared/commands'
import { ControlError } from '../shared/controlProtocol'
import { parseArgs } from './args'
import { LIMITS, runInvocation, type ClientHost, type Limits } from './run'

// The endpoints are real, in a directory of the test, and served by this process.
const onWindows = process.platform === 'win32'
let root: string
let pipes: string
let cleanups: (() => unknown)[]
let startApp: ReturnType<typeof vi.fn<ClientHost['startApp']>>

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'stoa-'))
  pipes = `\\\\.\\pipe\\stoa-test-${randomUUID()}`
  process.env.STOA_CONFIG_DIR = join(root, 'config')
  cleanups = []
  startApp = vi.fn<ClientHost['startApp']>(() => Promise.resolve())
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

const shortLimits: Limits = { ...LIMITS, readyMs: 150, goneMs: 150, pollMs: 5 }

const run = (line: string, limits: Limits = LIMITS): Promise<unknown> =>
  runInvocation(parseArgs(line.split(' ')), { endpointOf, startApp }, limits).then(
    ({ value }) => value
  )

const error = (code: string, message = ''): unknown =>
  expect.objectContaining({ code, message: expect.stringContaining(message) as string })

const command = (id: string, more: Partial<CommandDef> = {}): CommandDef => ({
  id,
  description: id,
  scope: 'workspace',
  nodeTypes: [],
  params: [],
  runsIn: 'backend',
  ...more
})

interface Held {
  server: ControlServer
  focus: ReturnType<typeof vi.fn<CommandHandler>>
  close: ReturnType<typeof vi.fn<CommandHandler>>
  resize: ReturnType<typeof vi.fn<CommandHandler>>
  state: { ready: boolean }
}

/** Stands for a process that holds the workspace. It has the nodes `deck` and `tabs`. */
async function hold(name: string, ready = true): Promise<Held> {
  const state = { ready }
  const registry = new CommandRegistry((id) => (['deck', 'tabs'].includes(id) ? id : undefined))
  const focus = vi.fn<CommandHandler>()
  const close = vi.fn<CommandHandler>(() => void setImmediate(() => void server.close()))
  const resize = vi.fn<CommandHandler>((args, node) => ({ args, node }))
  registry.register(command('window.focus'), focus)
  registry.register(command('workspace.close'), close)
  registry.register(
    command('deck.resize', {
      scope: 'node',
      nodeTypes: ['deck'],
      params: [{ name: 'width', type: 'number', required: true, description: 'A width.' }]
    }),
    resize
  )
  const claimed = await claim(await endpointOf(name), {
    workspace: name,
    commands: registry,
    isReady: () => state.ready
  })
  if (claimed.status !== 'owned') throw new Error(`The workspace is ${claimed.status}.`)
  const { server } = claimed
  cleanups.push(() => server.close())
  return { server, focus, close, resize, state }
}

/** Stands for a process that answers nothing, or only `ping`. */
async function hang(name: string, answersPing = false): Promise<void> {
  // This makes the directory as the app does.
  await (await hold(name)).server.close()
  const sockets: Socket[] = []
  const server = createServer((socket) => {
    sockets.push(socket)
    socket.on('error', () => {})
    socket.on('data', (line) => {
      const { id, command } = JSON.parse(line.toString()) as { id: number; command: string }
      if (command !== 'ping' || !answersPing) return
      const result = { workspace: name, pid: 1, protocol: 1, ready: true }
      socket.write(`${JSON.stringify({ id, ok: true, result })}\n`)
    })
  })
  const address = await endpointOf(name)
  await new Promise<void>((resolve) => server.listen(address, resolve))
  cleanups.push(async () => {
    for (const socket of sockets) socket.destroy()
    await new Promise((resolve) => server.close(resolve))
  })
}

describe('finding the workspace', () => {
  it('ignores casing, and uses the stored name (RCL-11)', async () => {
    await createWorkspace('Work')
    await hold('Work')
    expect(await run('workspaces close wORK')).toEqual({ name: 'Work', state: 'closed' })
  })

  it.each([
    'workspaces create 1st',
    'workspaces open 1st',
    'workspaces close 1st',
    'commands list -w 1st',
    'run x -w 1st'
  ])('refuses the name in "%s" (RCL-12)', async (line) => {
    await expect(run(line)).rejects.toEqual(error('invalid-name', '1st'))
    expect(startApp).not.toHaveBeenCalled()
  })

  it('does not trim a name to make it valid (RCL-12)', async () => {
    const invocation = { command: 'workspaces create', name: ' work' } as const
    await expect(runInvocation(invocation, { endpointOf, startApp })).rejects.toEqual(
      error('invalid-name')
    )
  })

  const naming = [
    'workspaces open work',
    'workspaces close work',
    'commands list -w work',
    'run x -w work'
  ]
  it.each(naming)('does not find an unknown one for "%s" (RCL-13)', async (line) => {
    await createWorkspace('other')
    await expect(run(line)).rejects.toEqual(error('unknown-workspace', 'work'))
    expect(startApp).not.toHaveBeenCalled()
  })

  it.each(naming.slice(1))('needs it to be open for "%s" (RCL-14)', async (line) => {
    await createWorkspace('work')
    await expect(run(line)).rejects.toEqual(error('not-open', 'work'))
  })

  it.each(naming)('reports a holder that does not answer to "%s" (RCL-15)', async (line) => {
    await createWorkspace('work')
    await hang('work')
    await expect(run(line)).rejects.toEqual(error('unresponsive', 'work'))
    expect(startApp).not.toHaveBeenCalled()
  })

  it.each(naming)('reports a holder that stops answering to "%s" (RCL-15)', async (line) => {
    await createWorkspace('work')
    await hang('work', true)
    const limits = { ...LIMITS, requestMs: 50 }
    await expect(run(line, limits)).rejects.toEqual(error('unresponsive', 'work'))
  })

  it.each([
    'workspaces open unusable',
    'workspaces close unusable',
    'commands list -w unusable',
    'run x -w unusable'
  ])('gives the reason if the endpoint is not usable for "%s" (RCL-33)', async (line) => {
    await createWorkspace('unusable')
    const failure = run(line)
    await expect(failure).rejects.toThrow('The path is too long.')
    await expect(failure).rejects.not.toHaveProperty('code')
    expect(startApp).not.toHaveBeenCalled()
  })
})

describe('workspaces list (RCL-16)', () => {
  it('gives every stored workspace with its state', async () => {
    for (const name of ['a', 'b', 'c', 'unusable']) await createWorkspace(name)
    await hold('b', false)
    await hang('c')
    expect(await run('workspaces list')).toEqual([
      { name: 'a', state: 'closed' },
      { name: 'b', state: 'open', pid: process.pid },
      { name: 'c', state: 'unresponsive' },
      { name: 'unusable', state: 'closed' }
    ])
  })

  it('gives none without a configuration directory', async () => {
    expect(await run('workspaces list')).toEqual([])
  })

  it('fails without a code of the client if the directory cannot be read (RCL-33)', async () => {
    // The parent must exist: Windows gives ENOENT for what is below a file further up.
    await mkdir(join(root, 'config'))
    await writeFile(workspacesDir(), 'a file')
    await expect(run('workspaces list')).rejects.toThrow('ENOTDIR')
  })
})

describe('workspaces create', () => {
  it('stores the workspace, gives its entry and does not open it (RCL-17, RCL-27)', async () => {
    expect(await run('workspaces create work')).toEqual({ name: 'work', state: 'closed' })
    expect(await readdir(workspacesDir())).toEqual(['work.yaml'])
    expect(startApp).not.toHaveBeenCalled()
  })

  it('refuses a name that is taken, ignoring casing (RCL-18)', async () => {
    await createWorkspace('Work')
    await expect(run('workspaces create work')).rejects.toEqual(error('name-taken', 'work'))
    expect(await readdir(workspacesDir())).toEqual(['Work.yaml'])
  })
})

describe('workspaces open, closed', () => {
  it('starts the app, and waits until it is ready (RCL-19, RCL-27)', async () => {
    await createWorkspace('Work')
    let held: Held | undefined
    startApp.mockImplementation(async () => {
      held = await hold('Work', false)
    })
    let done = false
    const opening = run('workspaces open work --background').finally(() => (done = true))
    await vi.waitFor(() => expect(held).toBeDefined())
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(done).toBe(false)
    held!.state.ready = true

    expect(await opening).toEqual({ name: 'Work', state: 'open', pid: process.pid })
    expect(startApp).toHaveBeenCalledExactlyOnceWith(
      'Work',
      expect.objectContaining({ background: true })
    )
    expect(held!.focus).not.toHaveBeenCalled()
  })

  it('fails if the app does not come (RCL-20)', async () => {
    await createWorkspace('work')
    await expect(run('workspaces open work', shortLimits)).rejects.toEqual(error('start-failed'))
    expect(startApp).toHaveBeenCalledOnce()
  })

  it('fails if the app does not become ready (RCL-20)', async () => {
    await createWorkspace('work')
    startApp.mockImplementation(async () => void (await hold('work', false)))
    await expect(run('workspaces open work', shortLimits)).rejects.toEqual(error('start-failed'))
  })

  it('waits 30 seconds for the app (RCL-20)', () => {
    expect(LIMITS.readyMs).toBe(30_000)
  })
})

describe('workspaces open, open (RCL-21)', () => {
  const entry = { name: 'work', state: 'open', pid: process.pid }

  it('focuses the window, and starts no app', async () => {
    await createWorkspace('work')
    const { focus } = await hold('work')
    expect(await run('workspaces open work')).toEqual(entry)
    expect(focus).toHaveBeenCalledOnce()
    expect(startApp).not.toHaveBeenCalled()
  })

  it('leaves out the focus with --background', async () => {
    await createWorkspace('work')
    const { focus } = await hold('work')
    expect(await run('workspaces open work --background')).toEqual(entry)
    expect(focus).not.toHaveBeenCalled()
  })

  it('waits until it is ready before it focuses', async () => {
    await createWorkspace('work')
    const { focus, state } = await hold('work', false)
    focus.mockImplementation(() => void expect(state.ready).toBe(true))
    setTimeout(() => (state.ready = true), 100)
    expect(await run('workspaces open work')).toEqual(entry)
    expect(focus).toHaveBeenCalledOnce()
  })

  it('fails if it does not become ready', async () => {
    await createWorkspace('work')
    const { focus } = await hold('work', false)
    await expect(run('workspaces open work', shortLimits)).rejects.toEqual(error('unresponsive'))
    expect(focus).not.toHaveBeenCalled()
    expect(startApp).not.toHaveBeenCalled()
  })

  it('starts the app if the holder ends before it was ready', async () => {
    await createWorkspace('work')
    const { server } = await hold('work', false)
    startApp.mockImplementation(async () => void (await hold('work')))
    setTimeout(() => void server.close(), 50)
    expect(await run('workspaces open work')).toEqual(entry)
    expect(startApp).toHaveBeenCalledOnce()
  })
})

describe('workspaces close', () => {
  it('waits until the endpoint is gone (RCL-25, RCL-27)', async () => {
    await createWorkspace('work')
    const { server, close } = await hold('work')
    close.mockImplementation(() => {})
    let done = false
    const closing = run('workspaces close work').finally(() => (done = true))
    await vi.waitFor(() => expect(close).toHaveBeenCalledOnce())
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(done).toBe(false)

    await server.close()
    expect(await closing).toEqual({ name: 'work', state: 'closed' })
  })

  it('fails if the endpoint stays (RCL-26)', async () => {
    await createWorkspace('work')
    const { close } = await hold('work')
    close.mockImplementation(() => {})
    await expect(run('workspaces close work', shortLimits)).rejects.toEqual(error('unresponsive'))
    expect(LIMITS.goneMs).toBe(10_000)
  })
})

describe('commands list (RCL-28)', () => {
  const ids = async (line: string): Promise<string[]> =>
    ((await run(line)) as CommandDef[]).map(({ id }) => id)

  it('gives all commands, or those for a node', async () => {
    await createWorkspace('work')
    await hold('work')
    const ofWorkspace = ['window.focus', 'workspace.close']
    expect(await ids('commands list -w work')).toEqual([...ofWorkspace, 'deck.resize'])
    expect(await ids('commands list -w work --node tabs')).toEqual(ofWorkspace)
    await expect(run('commands list -w work --node none')).rejects.toEqual(error('unknown-node'))
  })
})

describe('run', () => {
  it('converts the flags and gives the answer (RCL-29, RCL-30)', async () => {
    await createWorkspace('work')
    await hold('work')
    expect(await run('run deck.resize -w work --node deck --width 600')).toEqual({
      args: { width: 600 },
      node: 'deck'
    })
    expect(await run('run window.focus -w work')).toBeNull()
  })

  it('does not run the command if a flag does not fit (RCL-31)', async () => {
    await createWorkspace('work')
    const { resize, focus } = await hold('work')
    await expect(run('run deck.resize -w work --node deck --width x')).rejects.toEqual(
      error('usage')
    )
    await expect(run('run deck.resize -w work --width x')).rejects.toEqual(error('usage'))
    await expect(run('run window.focus -w work --x')).rejects.toEqual(error('usage'))
    expect(resize).not.toHaveBeenCalled()
    expect(focus).not.toHaveBeenCalled()
  })

  it.each([
    ['unknown-command', 'run none -w work'],
    ['unknown-command', 'run none -w work --node none'],
    ['unknown-node', 'run deck.resize -w work --node none'],
    ['wrong-node-type', 'run deck.resize -w work --node tabs']
  ])('gives %s for "%s", whatever the flags (RCL-34)', async (code, line) => {
    await createWorkspace('work')
    await hold('work')
    for (const flags of ['', ' --width 1', ' --width x', ' --other', ' --width 1 --width 2']) {
      await expect(run(line + flags)).rejects.toEqual(error(code))
    }
  })

  it('passes on the error of the command (RCL-10)', async () => {
    await createWorkspace('work')
    const { resize } = await hold('work')
    resize.mockImplementation(() => {
      throw new ControlError('refused', 'Too wide.')
    })
    await expect(run('run deck.resize -w work --node deck --width 9')).rejects.toEqual(
      error('refused', 'Too wide.')
    )
  })
})

describe('the time for an answer (RCL-32)', () => {
  it.each([
    ['run window.focus -w work', 'commands.run', 10_000],
    ['run window.focus -w work', 'commands.list', 5000],
    ['commands list -w work', 'commands.list', 5000],
    ['workspaces open work', 'window.focus', 5000],
    ['workspaces close work', 'workspace.close', 5000]
  ])('is for "%s", request %s, %i ms', async (line, request, limitMs) => {
    await createWorkspace('work')
    await hold('work')
    const spy = vi.spyOn(ControlClient.prototype, 'request')
    await run(line)
    expect(spy).toHaveBeenCalledWith(request, expect.anything(), limitMs)
  })
})
