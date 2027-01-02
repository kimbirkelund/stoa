import { connect, type Socket } from 'node:net'
import {
  ControlError,
  type ControlErrorCode,
  encodeMessage,
  MessageDecoder,
  parseResponse,
  type ControlId,
  type ControlResponse
} from '../shared/controlProtocol'

/** How long a process has to answer `ping` before it counts as not answering (RCE-7, RCE-18). */
export const PING_LIMIT_MS = 500
/** How long it has for any other command (RWS-12). */
export const REQUEST_LIMIT_MS = 5000

interface PendingRequest {
  resolve: (response: ControlResponse) => void
  reject: (error: Error) => void
}

/** A connection to the control endpoint of a process. */
export class ControlClient {
  private lastId = 0
  private readonly pending = new Map<ControlId, PendingRequest>()

  private constructor(private readonly socket: Socket) {
    const decoder = new MessageDecoder()
    socket.on('data', (chunk) => {
      for (const message of decoder.push(chunk)) {
        const response = parseResponse(message)
        if (response && response.id !== null) this.pending.get(response.id)?.resolve(response)
      }
    })
    // An error is followed by `close`.
    socket.on('error', () => {})
    socket.on('close', () => {
      for (const { reject } of this.pending.values()) reject(connectionClosed())
    })
  }

  /** Connects to `address`; rejects with the error of the socket if nothing accepts. */
  static async connect(address: string, limitMs = REQUEST_LIMIT_MS): Promise<ControlClient> {
    const socket = connect(address)
    const connected = new Promise<void>((resolve, reject) => {
      socket.once('connect', resolve)
      socket.once('error', reject)
    })
    try {
      await withLimit(connected, limitMs, `Could not connect to ${address}`)
    } catch (err) {
      socket.destroy()
      throw err
    }
    return new ControlClient(socket)
  }

  /**
   * Sends a request and returns the result. Rejects with a `ControlError` if the answer is a
   * failure, and with another error if the connection drops or there is no answer in time.
   */
  async request(
    command: string,
    args: Record<string, unknown> = {},
    limitMs = REQUEST_LIMIT_MS
  ): Promise<unknown> {
    if (!this.socket.writable) throw connectionClosed()
    const id = ++this.lastId
    const answer = new Promise<ControlResponse>((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
    })
    try {
      this.socket.write(encodeMessage({ id, command, args }))
      const response = await withLimit(answer, limitMs, `No answer to "${command}"`)
      if (!response.ok) {
        // A newer process may answer with a code that is not in the type; it is passed on as it is.
        const code = response.error.code as ControlErrorCode
        throw new ControlError(code, response.error.message)
      }
      return response.result
    } finally {
      this.pending.delete(id)
    }
  }

  close(): void {
    this.socket.destroy()
  }
}

function connectionClosed(): Error {
  return new Error('The connection to the control endpoint is closed.')
}

function withLimit<T>(promise: Promise<T>, limitMs: number, failure: string): Promise<T> {
  return new Promise((resolve, reject) => {
    // If this process was busy, the answer may be waiting to be read: timers run before input is
    // read, and immediates after it.
    const timer = setTimeout(
      () => setImmediate(() => reject(new Error(`${failure} within ${limitMs} ms.`))),
      limitMs
    )
    promise.then(resolve, reject).finally(() => clearTimeout(timer))
  })
}
