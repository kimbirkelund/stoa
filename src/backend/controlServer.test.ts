import { fork, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { chmod, mkdir, mkdtemp, readdir, rm, stat, symlink } from 'node:fs/promises'
import { connect, createServer, type Server } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'vite'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CommandDef } from '../shared/commands'
import { ControlError } from '../shared/controlProtocol'
import { CommandRegistry } from './commands/registry'
import { ControlClient } from './controlClient'
import { claim, findHolder, type CommandSource, type ControlServer } from './controlServer'
import type { ClaimantMessage } from './controlServer.claimant'

// Real sockets, in a directory of the test and never at the address of a workspace.
const onWindows = process.platform === 'win32'
let root: string
let directory: string
let cleanups: (() => unknown)[]

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'stoa-'))
  directory = join(root, 'e')
  cleanups = []
})

afterEach(async () => {
  vi.restoreAllMocks()
  for (const cleanup of cleanups.reverse()) await cleanup()
  await rm(root, { recursive: true, force: true })
})

function addressOf(name: string): string {
  return onWindows
    ? `\\\\.\\pipe\\stoa-test-${randomUUID()}-${name}`
    : join(directory, `${name}.sock`)
}

type Handlers = Record<string, (args: unknown) => unknown>

/** Runs the handler with the name of the command, whatever the node and the arguments. */
const sourceOf = (handlers: Handlers): CommandSource => ({
  list: () => [],
  run: (id, _node, args) => handlers[id](args)
})

const own = (address: string, handlers?: Handlers): Promise<ControlServer> =>
  ownWith(address, handlers && sourceOf(handlers))

async function ownWith(address: string, commands?: CommandSource): Promise<ControlServer> {
  const result = await claim(address, { workspace: 'Work', commands })
  if (result.status !== 'owned') throw new Error(`Not owned but ${result.status}.`)
  cleanups.push(() => result.server.close())
  return result.server
}

async function client(address: string): Promise<ControlClient> {
  const connected = await ControlClient.connect(address)
  cleanups.push(() => connected.close())
  return connected
}

/** A server that is no control endpoint; it accepts connections and says nothing. */
async function silentServer(address: string): Promise<Server> {
  const server = createServer((socket) => socket.on('error', () => {}).resume())
  server.listen(address)
  await once(server, 'listening')
  cleanups.push(() => server.close())
  return server
}

const pong = (pid = process.pid): unknown => ({
  workspace: 'Work',
  pid,
  protocol: 1,
  ready: false
})

describe('requests', () => {
  it('tells in each answer to ping whether the window is ready at that time (RCE-30)', async () => {
    const address = addressOf('work')
    let ready = false
    const result = await claim(address, { workspace: 'Work', isReady: () => ready })
    if (result.status !== 'owned') throw new Error(`Not owned but ${result.status}.`)
    cleanups.push(() => result.server.close())
    const asking = await client(address)
    expect(await asking.request('ping')).toMatchObject({ ready: false })
    ready = true
    expect(await asking.request('ping')).toMatchObject({ ready: true })
    // The page reloads.
    ready = false
    expect(await asking.request('ping')).toMatchObject({ ready: false })
  })

  it('answers ping (RCE-15)', async () => {
    const address = addressOf('work')
    await own(address)
    expect(await (await client(address)).request('ping')).toEqual(pong())
  })

  it('runs a command with its arguments and returns the result (RCE-11)', async () => {
    const address = addressOf('work')
    await own(address, { echo: (args) => Promise.resolve(args) })
    expect(await (await client(address)).request('echo', { a: 1 })).toEqual({ a: 1 })
  })

  it.each(['no.such', 'toString'])('refuses the unknown command %s (RCE-14)', async (command) => {
    const address = addressOf('work')
    await own(address)
    await expect((await client(address)).request(command)).rejects.toMatchObject({
      code: 'unknown-command'
    })
  })

  it('answers a line that is not a request and keeps the connection (RCE-19)', async () => {
    const address = addressOf('work')
    await own(address)
    const socket = connect(address)
    cleanups.push(() => socket.destroy())
    let received = ''
    socket.on('data', (chunk) => (received += chunk.toString()))
    socket.write('nonsense\n{"id":7,"command":"ping","args":{}}\n')
    await vi.waitFor(() => expect(received.split('\n')).toHaveLength(3))
    const [refusal, answer] = received
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as unknown)
    expect(refusal).toMatchObject({ id: null, ok: false, error: { code: 'invalid-request' } })
    expect(answer).toEqual({ id: 7, ok: true, result: pong() })
  })

  it('answers with the code of a command that refuses, and still answers ping (RCE-21)', async () => {
    const address = addressOf('work')
    await own(address, {
      'window.focus': () => {
        throw new ControlError('quitting', 'On its way out.')
      }
    })
    const asking = await client(address)
    await expect(asking.request('window.focus')).rejects.toMatchObject({ code: 'quitting' })
    expect(await asking.request('ping')).toEqual(pong())
  })

  it.each([
    ['throws', () => Promise.reject(new Error('Broken.'))],
    ['returns what JSON cannot hold', () => 1n]
  ])('answers with an error when a command %s (RCE-12)', async (_, broken) => {
    const address = addressOf('work')
    await own(address, { broken })
    const asking = await client(address)
    await expect(asking.request('broken')).rejects.toMatchObject({ code: 'command-failed' })
    expect(await asking.request('ping')).toEqual(pong())
  })

  it('survives a client that disconnects before its answer', async () => {
    const address = addressOf('work')
    let finish = (): void => {}
    const slow = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)))
    await own(address, { slow })
    const leaving = await ControlClient.connect(address)
    const answer = expect(leaving.request('slow')).rejects.toThrow('closed')
    await vi.waitFor(() => expect(slow).toHaveBeenCalled())
    leaving.close()
    await answer
    finish()
    expect(await (await client(address)).request('ping')).toEqual(pong())
  })

  it('gives up on an answer that does not come in time (RWS-12)', async () => {
    const address = addressOf('work')
    await own(address, { hang: () => new Promise(() => {}) })
    await expect((await client(address)).request('hang', {}, 30)).rejects.toThrow('within 30 ms')
  })
})

describe('registered commands (RCE-26)', () => {
  const greet: CommandDef = {
    id: 'app.greet',
    description: 'Greet.',
    scope: 'workspace',
    nodeTypes: [],
    params: [{ name: 'name', type: 'string', required: false, description: 'Who to greet.' }],
    runsIn: 'backend'
  }
  const pick: CommandDef = { ...greet, id: 'row.pick', scope: 'node', nodeTypes: ['row'] }

  async function setup() {
    const registry = new CommandRegistry((id) => ({ r1: 'row', d1: 'deck' })[id])
    registry.register(greet, ({ name }) => `Hello ${name}`)
    registry.register(pick, (args, node) => ({ node, args }))
    const address = addressOf('work')
    await ownWith(address, registry)
    return { registry, asking: await client(address) }
  }

  it('lists all commands, or those for a node (RCE-28)', async () => {
    const { asking } = await setup()
    expect(await asking.request('commands.list')).toEqual([greet, pick])
    expect(await asking.request('commands.list', { node: 'r1' })).toEqual([greet, pick])
    expect(await asking.request('commands.list', { node: 'd1' })).toEqual([greet])
  })

  it('runs a command, on a node if it takes one (RCE-29)', async () => {
    const { asking } = await setup()
    const args = { name: 'x' }
    expect(await asking.request('commands.run', { command: 'app.greet', args })).toBe('Hello x')
    expect(await asking.request('commands.run', { command: 'row.pick', node: 'r1', args })).toEqual(
      { node: 'r1', args }
    )
  })

  it('runs a workspace command by its own id, but no node command (RCM-8, RCM-12)', async () => {
    const { asking } = await setup()
    expect(await asking.request('app.greet', { name: 'x' })).toBe('Hello x')
    await expect(asking.request('row.pick')).rejects.toMatchObject({ code: 'invalid-args' })
  })

  it('sees what is registered and unregistered later (RCM-2)', async () => {
    const { registry, asking } = await setup()
    registry.register({ ...greet, id: 'app.late' }, () => 'late')
    registry.unregister('app.greet')
    expect(await asking.request('app.late')).toBe('late')
    expect(await asking.request('commands.list')).toHaveLength(2)
    await expect(asking.request('app.greet')).rejects.toMatchObject({ code: 'unknown-command' })
  })

  it.each([
    ['unknown-node', 'commands.list', { node: 'nope' }],
    ['invalid-args', 'commands.list', { node: 1 }],
    ['invalid-args', 'commands.list', { type: 'row' }],
    ['invalid-args', 'commands.run', {}],
    ['invalid-args', 'commands.run', { command: 1, args: {} }],
    ['invalid-args', 'commands.run', { command: 'row.pick', node: 1, args: {} }],
    ['invalid-args', 'commands.run', { command: 'app.greet', args: {}, more: 1 }],
    ['invalid-args', 'commands.run', { command: 'app.greet' }],
    ['invalid-args', 'commands.run', { command: 'app.greet', args: [] }],
    ['unknown-command', 'commands.run', { command: 'nope' }],
    ['unknown-command', 'commands.run', { command: 'ping', args: {} }],
    ['wrong-node-type', 'commands.run', { command: 'row.pick', node: 'd1', args: {} }]
  ])('answers %s to %s with %j', async (code, command, args) => {
    const { asking } = await setup()
    await expect(asking.request(command, args)).rejects.toMatchObject({ code })
  })
})

describe('claim', () => {
  it('gives a client to the live holder (RCE-7)', async () => {
    const address = addressOf('work')
    await own(address)
    const second = await claim(address, { workspace: 'other' })
    if (second.status !== 'held') throw new Error(`Not held but ${second.status}.`)
    cleanups.push(() => second.holder.close())
    expect(await second.holder.request('ping')).toEqual(pong())
  })

  it('leaves an endpoint alone that does not answer (RCE-18)', async () => {
    const address = addressOf('work')
    await mkdir(directory, { mode: 0o700 })
    await silentServer(address)
    const started = performance.now()
    expect(await claim(address, { workspace: 'work' })).toEqual({ status: 'unresponsive' })
    expect(performance.now() - started).toBeGreaterThan(450)
    expect(await findHolder(address)).toBe('unresponsive')
  })
})

describe('findHolder', () => {
  it('finds none when nothing was ever bound, and creates nothing', async () => {
    expect(await findHolder(addressOf('work'))).toBeUndefined()
    expect(await readdir(root)).toEqual([])
  })
})

describe('close (RCE-9)', () => {
  it('lets the address go, so that it can be claimed again', async () => {
    const address = addressOf('work')
    const server = await own(address)
    await client(address)
    await server.close()
    expect(await findHolder(address)).toBeUndefined()
    if (!onWindows) expect(await readdir(directory)).toEqual(['work.lock'])
    await own(address)
  })

  it('still sends an answer that was given', async () => {
    const address = addressOf('work')
    const server = await own(address, {
      'workspace.close': () => {
        setImmediate(() => void server.close())
        return 'x'.repeat(1_000_000)
      }
    })
    const answer = await (await client(address)).request('workspace.close')
    expect(answer).toHaveLength(1_000_000)
  })

  it.skipIf(onWindows)('leaves a socket that is not its own', async () => {
    const address = addressOf('work')
    const server = await own(address)
    await rm(address)
    const other = await silentServer(address)
    await server.close()
    expect(await readdir(directory)).toContain('work.sock')
    expect(other.listening).toBe(true)
  })

  it.skipIf(onWindows)('ends also when the socket cannot be removed', async () => {
    const address = addressOf('work')
    const server = await own(address)
    const log = vi.spyOn(console, 'error').mockReturnValue()
    await chmod(directory, 0o500)
    await server.close()
    expect(log).toHaveBeenCalledOnce()
    await own(address)
  })
})

describe.skipIf(onWindows)('the directory of the socket', () => {
  const mode = async (): Promise<number> => (await stat(directory)).mode & 0o777

  it('is created for its owner only (RCE-5)', async () => {
    await own(addressOf('work'))
    expect(await mode()).toBe(0o700)
  })

  it('is restricted to its owner if it was not', async () => {
    await mkdir(directory)
    await chmod(directory, 0o755)
    await own(addressOf('work'))
    expect(await mode()).toBe(0o700)
  })

  it('is refused if it belongs to another user (RCE-6)', async () => {
    await mkdir(directory, { mode: 0o700 })
    const uid = process.getuid!()
    vi.spyOn(process, 'getuid').mockReturnValue(uid + 1)
    await expect(claim(addressOf('work'), { workspace: 'work' })).rejects.toThrow('another user')
    await expect(findHolder(addressOf('work'))).rejects.toThrow('another user')
    expect(await readdir(directory)).toEqual([])
  })

  it('is refused if it is a symbolic link', async () => {
    await mkdir(join(root, 'target'), { mode: 0o700 })
    await symlink(join(root, 'target'), directory)
    await expect(claim(addressOf('work'), { workspace: 'work' })).rejects.toThrow('not a directory')
  })
})

describe('claims of several processes', () => {
  let bundle: string

  beforeAll(async () => {
    bundle = await mkdtemp(join(tmpdir(), 'stoa-claimant-'))
    await build({
      configFile: false,
      logLevel: 'error',
      build: {
        ssr: join(import.meta.dirname, 'controlServer.claimant.ts'),
        outDir: bundle,
        emptyOutDir: false,
        rollupOptions: { output: { entryFileNames: 'claimant.mjs' } }
      }
    })
  })

  afterAll(() => rm(bundle, { recursive: true, force: true }))

  async function startClaimant(): Promise<ChildProcess> {
    const child = fork(join(bundle, 'claimant.mjs'), { execArgv: [] })
    cleanups.push(() => kill(child))
    await once(child, 'message')
    return child
  }

  async function ask(child: ChildProcess, message: ClaimantMessage): Promise<unknown> {
    const answer = once(child, 'message')
    child.send(message)
    return ((await answer) as unknown[])[0]
  }

  async function kill(child: ChildProcess): Promise<void> {
    if (child.exitCode !== null || child.signalCode !== null) return
    const exited = once(child, 'exit')
    child.kill('SIGKILL')
    await exited
  }

  it('takes over the socket of a killed process (RCE-8)', async () => {
    const address = addressOf('work')
    const killed = await startClaimant()
    expect(await ask(killed, { claim: address })).toBe('owned')
    await kill(killed)
    await own(address)
    expect(await (await client(address)).request('ping')).toEqual(pong())
  })

  it(
    'lets exactly one of them take over a stale address (RCE-22)',
    { timeout: 60_000 },
    async () => {
      const addresses = Array.from({ length: 25 }, (_, i) => addressOf(`w${i}`))
      const killed = await startClaimant()
      for (const address of addresses) expect(await ask(killed, { claim: address })).toBe('owned')
      await kill(killed)

      const claimants = await Promise.all(Array.from({ length: 8 }, startClaimant))
      for (const address of addresses) {
        const outcomes = await Promise.all(claimants.map((child) => ask(child, { claim: address })))
        expect([...outcomes].sort()).toEqual([...Array<string>(7).fill('held'), 'owned'])
        const { pid } = claimants[outcomes.indexOf('owned')]
        expect(await (await client(address)).request('ping')).toMatchObject({ pid })
      }
    }
  )

  // macOS refuses connections to a process whose queue is full, as if its socket were stale.
  it.skipIf(onWindows)('does not take over from a process that hangs (RCE-25)', async () => {
    const address = addressOf('work')
    const hung = await startClaimant()
    expect(await ask(hung, { claim: address })).toBe('owned')
    expect(await ask(hung, { hang: true })).toBe('hanging')
    let accepted = true
    for (let i = 0; accepted && i < 1000; i++) {
      const socket = connect(address)
      cleanups.push(() => socket.destroy())
      accepted = await new Promise<boolean>((resolve) => {
        socket.once('connect', () => resolve(true))
        socket.on('error', () => resolve(false))
      })
    }
    expect(accepted).toBe(false)

    expect(await claim(address, { workspace: 'work' })).toEqual({ status: 'unresponsive' })
    expect(await readdir(directory)).toContain('work.sock')
    await kill(hung)
    await own(address)
  })

  it.skipIf(onWindows)(
    'does not take over when only the socket file is gone (RCE-25)',
    async () => {
      const address = addressOf('work')
      const holder = await startClaimant()
      expect(await ask(holder, { claim: address })).toBe('owned')
      await rm(address)
      expect(await claim(address, { workspace: 'work' })).toEqual({ status: 'unresponsive' })
      await kill(holder)
      await own(address)
    }
  )

  it.skipIf(onWindows)('is not locked out by a process killed while it takes over', async () => {
    const address = addressOf('work')
    await mkdir(directory, { mode: 0o700 })
    const killed = await startClaimant()
    expect(await ask(killed, { lock: address })).toBe('locked')
    // As left behind by a process that had bound its socket but not moved it yet.
    await silentServer(join(directory, 'work.new'))
    expect(await claim(address, { workspace: 'work' })).toEqual({ status: 'unresponsive' })
    await kill(killed)
    await own(address)
    expect((await readdir(directory)).sort()).toEqual(['work.lock', 'work.sock'])
  })

  it.skipIf(onWindows)('closes without waiting when another process has the lock', async () => {
    const address = addressOf('work')
    const server = await own(address)
    // Only possible if something removes the file of the lock.
    await rm(join(directory, 'work.lock'))
    const other = await startClaimant()
    expect(await ask(other, { lock: address })).toBe('locked')
    const started = performance.now()
    await server.close()
    expect(performance.now() - started).toBeLessThan(1000)
    expect(await readdir(directory)).toEqual(['work.lock'])
  })
})
