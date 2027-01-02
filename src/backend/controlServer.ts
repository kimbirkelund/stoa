import { chmod, lstat, mkdir, rename, rm, unlink } from 'node:fs/promises'
import { connect, createServer, type Server, type Socket } from 'node:net'
import { basename, dirname, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import {
  CONTROL_PROTOCOL_VERSION,
  ControlError,
  encodeMessage,
  failureResponse,
  MessageDecoder,
  parseRequest,
  successResponse,
  type ControlResponse,
  type PingResult
} from '../shared/controlProtocol'
import { validateArgs, type Args, type ParamSpec } from '../shared/params'
import { CommandRegistry } from './commands/registry'
import { ControlClient, PING_LIMIT_MS } from './controlClient'
import { tryLockFile, type FileLock } from './fileLock'

// The endpoint of the workspace that this process holds. Having bound it is what
// makes this process the holder (RCE-2).
//
// A refused connection does not prove that a socket is stale: macOS also refuses when
// the queue of a process that hangs is full. So the holder keeps a lock on a file beside
// its socket for as long as it holds the workspace (RCE-25), and only who has that lock
// binds, replaces or removes the socket. That also makes a takeover exclusive (RCE-22). The
// system releases the lock of a killed process, whatever it was doing. A socket is bound
// under a temporary name and moved to its address once it listens, which replaces a stale
// one in one go. A named pipe needs none of this: it has one owner and ends with it.

/** Where the server finds the commands, at the time of each request (RCE-26). */
export type CommandSource = Pick<CommandRegistry, 'list' | 'run'>

export interface ClaimOptions {
  /** The stored name of the workspace, which `ping` returns. */
  workspace: string
  /** The commands that can be listed and run; none if left out. */
  commands?: CommandSource
  /** Whether the window is ready for commands, at the time of each `ping` (RCE-30); never if left out. */
  isReady?: () => boolean
}

export type Claim =
  | { status: 'owned'; server: ControlServer }
  /** Another process holds the workspace (RCE-7). The caller closes the client. */
  | { status: 'held'; holder: ControlClient }
  /** A process has the endpoint but does not answer `ping` (RCE-18). */
  | { status: 'unresponsive' }

/**
 * Tries to become the holder of the endpoint at `address`. Rejects if that is not possible for
 * another reason, such as a directory of another user (RCE-6).
 */
export async function claim(address: string, options: ClaimOptions): Promise<Claim> {
  if (!isPipe(address)) await createDirectory(dirname(address))
  let deadline: number | undefined
  for (;;) {
    const holder = await findHolder(address)
    if (holder === 'unresponsive') return { status: 'unresponsive' }
    if (holder) return { status: 'held', holder }
    const server = await ControlServer.tryStart(address, options)
    if (server) return { status: 'owned', server }
    // Another process is about to bind the endpoint, lets it go, or hangs.
    deadline ??= performance.now() + PING_LIMIT_MS
    if (performance.now() > deadline) return { status: 'unresponsive' }
    await delay(RETRY_MS)
  }
}

/**
 * The live process at `address`, or undefined if none accepts a connection. Tries again if a
 * connection drops, because then the process there is probably quitting. It does not touch the lock,
 * so it never gets in the way of a claim; only `claim` can tell a stale socket from a hung process.
 */
export async function findHolder(
  address: string
): Promise<ControlClient | 'unresponsive' | undefined> {
  if (!isPipe(address) && !(await checkDirectory(dirname(address)))) return undefined
  const deadline = performance.now() + PING_LIMIT_MS
  for (let left = PING_LIMIT_MS; left > 0; left = deadline - performance.now()) {
    let client: ControlClient | undefined
    try {
      client = await ControlClient.connect(address, left)
      await client.request('ping', {}, Math.max(1, deadline - performance.now()))
      return client
    } catch (err) {
      client?.close()
      if (!client && isUnowned(err)) return undefined
    }
    await delay(RETRY_MS)
  }
  return 'unresponsive'
}

const RETRY_MS = 10
/**
 * How long clients have to read the last answers when the server closes. Shorter than a claim waits
 * for the lock, so that a workspace can be opened again right after it was closed.
 */
const FLUSH_LIMIT_MS = 300

export class ControlServer {
  private readonly server: Server
  private readonly sockets = new Set<Socket>()
  private readonly workspace: string
  private readonly commands: CommandSource
  private readonly isReady: () => boolean
  /** Identifies the socket file of this server; undefined for a pipe. */
  private file: string | undefined
  /** Held as long as the workspace is; undefined for a pipe. */
  private lock: FileLock | undefined
  private closing: Promise<void> | undefined

  private constructor(
    private readonly address: string,
    {
      workspace,
      commands = new CommandRegistry(() => undefined),
      isReady = () => false
    }: ClaimOptions
  ) {
    this.workspace = workspace
    this.commands = commands
    this.isReady = isReady
    this.server = createServer((socket) => this.serve(socket))
  }

  /** Starts a server at `address`; undefined if another process has it. */
  static async tryStart(
    address: string,
    options: ClaimOptions
  ): Promise<ControlServer | undefined> {
    const control = new ControlServer(address, options)
    if (isPipe(address)) return (await control.bindPipe()) ? control : undefined
    const lock = tryLockFile(besideSocket(address, '.lock'))
    if (!lock) return undefined
    try {
      if (await isLive(address)) return undefined
      await control.bindSocket()
      control.lock = lock
      return control
    } finally {
      if (!control.lock) lock.release()
    }
  }

  /**
   * Removes the socket file, unless it is no longer the one of this server, and stops the server.
   * Answers that were given are still sent (RCE-9). Never rejects: a file that cannot be removed is
   * left as a stale socket, which the next process takes over.
   */
  close(): Promise<void> {
    this.closing ??= this.end()
    return this.closing
  }

  private async end(): Promise<void> {
    try {
      // While the server listens, its file id cannot be given to another file.
      if (this.file !== undefined && (await fileId(this.address)) === this.file) {
        await unlink(this.address)
      }
    } catch (err) {
      console.error(`Could not remove ${this.address}.`, err)
    }
    await this.stop()
    this.lock?.release()
  }

  // A pipe exists only as long as its process, and has one owner at most.
  private async bindPipe(): Promise<boolean> {
    try {
      await this.listen(this.address)
      return true
    } catch (err) {
      if (errorCode(err) === 'EADDRINUSE') return false
      throw err
    }
  }

  // Call it with the lock held.
  private async bindSocket(): Promise<void> {
    // Node removes the file it has bound when the server closes. That is this name, never
    // the address. A process killed on the way leaves it behind.
    const temporary = besideSocket(this.address, '.new')
    await rm(temporary, { force: true })
    await this.listen(temporary)
    try {
      this.file = await fileId(temporary)
      await rename(temporary, this.address)
    } catch (err) {
      await this.stop()
      throw err
    }
  }

  private listen(path: string): Promise<void> {
    return new Promise((resolve, reject) => {
      this.server.once('error', reject)
      this.server.listen(path, () => {
        this.server.off('error', reject)
        this.server.on('error', (err) => console.error('The control endpoint failed.', err))
        resolve()
      })
    })
  }

  private async stop(): Promise<void> {
    const closed = new Promise<void>((resolve) => this.server.close(() => resolve()))
    for (const socket of this.sockets) socket.destroySoon()
    const timer = setTimeout(() => {
      for (const socket of this.sockets) socket.destroy()
    }, FLUSH_LIMIT_MS)
    await closed
    clearTimeout(timer)
  }

  private serve(socket: Socket): void {
    this.sockets.add(socket)
    socket.on('close', () => this.sockets.delete(socket))
    // A client that disconnects while it is answered; `close` follows.
    socket.on('error', () => {})
    const decoder = new MessageDecoder()
    socket.on('data', (chunk) => {
      for (const message of decoder.push(chunk)) {
        void this.answer(message).then((line) => {
          if (socket.writable) socket.write(line)
        })
      }
    })
  }

  /** The line that answers a message; never rejects. */
  private async answer(message: unknown): Promise<Uint8Array> {
    const parsed = parseRequest(message)
    if (!parsed.ok) return encodeMessage(parsed.response)
    const { id, command, args } = parsed.request
    try {
      return encodeMessage(successResponse(id, await this.handle(command, args)))
    } catch (err) {
      return encodeMessage(toFailure(id, err))
    }
  }

  /** The result of a request, or a promise of it; throws or rejects if it fails. */
  private handle(name: string, args: Record<string, unknown>): unknown {
    switch (name) {
      case 'ping':
        return {
          workspace: this.workspace,
          pid: process.pid,
          protocol: CONTROL_PROTOCOL_VERSION,
          ready: this.isReady()
        } satisfies PingResult
      case 'commands.list': {
        const { node } = checkArgs([nodeParam], args) as { node?: string }
        return this.commands.list(node)
      }
      case 'commands.run': {
        // The registry checks the arguments of the command, after the command and the node (RCM-13).
        const { args: commandArgs, ...target } = args
        const { command, node } = checkArgs([commandParam, nodeParam], target) as {
          command: string
          node?: string
        }
        return this.commands.run(command, node, commandArgs)
      }
      default:
        // RCM-8
        return this.commands.run(name, undefined, args)
    }
  }
}

const commandParam: ParamSpec = {
  name: 'command',
  type: 'string',
  required: true,
  description: 'The id of the command.'
}

const nodeParam: ParamSpec = {
  name: 'node',
  type: 'string',
  required: false,
  description: 'The id of a node.'
}

// RCM-12
function checkArgs(params: readonly ParamSpec[], args: Record<string, unknown>): Args {
  const validation = validateArgs(params, args)
  if (!validation.ok) throw new ControlError('invalid-args', validation.message)
  return validation.args
}

function toFailure(id: string | number, err: unknown): ControlResponse {
  if (err instanceof ControlError) {
    return { id, ok: false, error: { code: err.code, message: err.message } }
  }
  return failureResponse(id, 'command-failed', err instanceof Error ? err.message : String(err))
}

/** Another file of the same workspace. */
function besideSocket(address: string, suffix: '.lock' | '.new'): string {
  return join(dirname(address), basename(address, '.sock') + suffix)
}

function isPipe(address: string): boolean {
  return address.startsWith('\\\\.\\pipe\\')
}

function errorCode(err: unknown): string | undefined {
  return (err as NodeJS.ErrnoException).code
}

/** Whether an error of connecting means that no process accepts: no file, or most likely a stale one. */
function isUnowned(err: unknown): boolean {
  return errorCode(err) === 'ENOENT' || errorCode(err) === 'ECONNREFUSED'
}

function isLive(address: string): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect(address)
    socket.once('connect', () => {
      socket.destroy()
      resolve(true)
    })
    socket.once('error', (err) => resolve(!isUnowned(err)))
  })
}

async function fileId(path: string): Promise<string | undefined> {
  try {
    const { dev, ino } = await lstat(path, { bigint: true })
    return `${dev}:${ino}`
  } catch (err) {
    if (errorCode(err) === 'ENOENT') return undefined
    throw err
  }
}

// RCE-5
async function createDirectory(path: string): Promise<void> {
  try {
    await mkdir(path, { mode: 0o700 })
  } catch (err) {
    if (errorCode(err) !== 'EEXIST') throw err
  }
}

// RCE-6: whether the directory exists; throws if another user could control what is
// in it. Not following a symbolic link, which another user can have put there.
async function checkDirectory(path: string): Promise<boolean> {
  try {
    if (await isPrivate(path)) return true
    await chmod(path, 0o700)
    if (await isPrivate(path)) return true
  } catch (err) {
    if (errorCode(err) === 'ENOENT') return false
    throw err
  }
  throw new Error(`The permissions of ${path} cannot be restricted to its owner.`)
}

async function isPrivate(path: string): Promise<boolean> {
  const stats = await lstat(path)
  if (!stats.isDirectory()) throw new Error(`${path} is not a directory.`)
  if (stats.uid !== process.getuid?.()) throw new Error(`${path} belongs to another user.`)
  return (stats.mode & 0o777) === 0o700
}
