// The protocol of the control endpoint (RCE-10): newline-delimited JSON, one
// message on each line. Pure: no sockets, so both ends and the tests share it.

export const CONTROL_PROTOCOL_VERSION = 1

/** What the endpoint serves itself (RCE-26); no command can have one of these names (RCM-3). */
export const PROTOCOL_REQUESTS = ['ping', 'commands.list', 'commands.run'] as const

/** The result of `ping` (RCE-15). */
export interface PingResult {
  /** The name of the workspace held, as it is stored. */
  workspace: string
  pid: number
  protocol: number
  /** Whether the workbench in the window listens for commands (RCE-30). */
  ready: boolean
}

/** Chosen by the client; tells which request a response answers. */
export type ControlId = string | number

export interface ControlRequest {
  id: ControlId
  command: string
  args: Record<string, unknown>
}

/** The codes that the endpoint answers with (RCE-27). */
export type ControlErrorCode =
  | 'invalid-request'
  | 'unknown-command'
  /** The arguments do not match the parameters, or a node is missing or not expected. */
  | 'invalid-args'
  | 'unknown-node'
  | 'wrong-node-type'
  /** The layout refused the operation; the message is the reason. */
  | 'refused'
  /** The command acts in the window, which does not show the given node. */
  | 'not-shown'
  /** The window did not answer in time. */
  | 'timeout'
  | 'quitting'
  /** The command threw an error that has no code of its own. */
  | 'command-failed'

/** A failure with a code: thrown by a command to answer with it, and by the client that gets it. */
export class ControlError extends Error {
  constructor(
    readonly code: ControlErrorCode,
    message: string
  ) {
    super(message)
    this.name = 'ControlError'
  }
}

export interface ControlSuccess {
  id: ControlId
  ok: true
  result: unknown
}

export interface ControlFailure {
  /** Null if the request was not valid (RCE-19). */
  id: ControlId | null
  ok: false
  /** The code is a `ControlErrorCode`, or one that only a newer process knows. */
  error: { code: string; message: string }
}

export type ControlResponse = ControlSuccess | ControlFailure

export function successResponse(id: ControlId, result: unknown): ControlSuccess {
  // JSON leaves out a member that is undefined, and a success always has a result (RCE-11).
  return { id, ok: true, result: result ?? null }
}

export function failureResponse(
  id: ControlId | null,
  code: ControlErrorCode,
  message: string
): ControlFailure {
  return { id, ok: false, error: { code, message } }
}

/** The line for a message. JSON escapes line breaks in values, so the only one is at the end. */
export function encodeMessage(message: ControlRequest | ControlResponse): Uint8Array {
  return new TextEncoder().encode(`${JSON.stringify(message)}\n`)
}

const NEWLINE = 0x0a

/**
 * Turns the chunks of one connection into messages, however the chunks divide the lines. It splits
 * bytes and not text, so a chunk may also end inside a character.
 */
export class MessageDecoder {
  private readonly utf8 = new TextDecoder('utf-8', { fatal: true })
  /** The chunks of the line that has not ended yet. */
  private partial: Uint8Array[] = []

  /** The value of each line that `chunk` completes; undefined for a line that is not JSON. */
  push(chunk: Uint8Array): unknown[] {
    const messages: unknown[] = []
    let start = 0
    for (let end; (end = chunk.indexOf(NEWLINE, start)) !== -1; start = end + 1) {
      messages.push(this.parse(concat([...this.partial, chunk.subarray(start, end)])))
      this.partial = []
    }
    if (start < chunk.length) this.partial.push(chunk.subarray(start))
    return messages
  }

  private parse(line: Uint8Array): unknown {
    try {
      return JSON.parse(this.utf8.decode(line))
    } catch {
      return undefined
    }
  }
}

function concat(parts: readonly Uint8Array[]): Uint8Array {
  const whole = new Uint8Array(parts.reduce((length, part) => length + part.length, 0))
  let offset = 0
  for (const part of parts) {
    whole.set(part, offset)
    offset += part.length
  }
  return whole
}

export type ParsedRequest =
  { ok: true; request: ControlRequest } | { ok: false; response: ControlFailure }

/** Checks a decoded message; if it is no valid request, gives the response to send (RCE-19). */
export function parseRequest(message: unknown): ParsedRequest {
  if (isRecord(message)) {
    const { id, command, args } = message
    if (isId(id) && typeof command === 'string' && isRecord(args)) {
      return { ok: true, request: { id, command, args } }
    }
  }
  return {
    ok: false,
    response: failureResponse(
      null,
      'invalid-request',
      'A request is one line of JSON: { "id": string or number, "command": string, "args": object }.'
    )
  }
}

/** Checks a decoded message; undefined if it is no response, as from an unknown process. */
export function parseResponse(message: unknown): ControlResponse | undefined {
  if (!isRecord(message)) return undefined
  const { id, ok, result, error } = message
  if (ok === true && isId(id) && result !== undefined) return { id, ok, result }
  if (ok === false && (isId(id) || id === null) && isRecord(error)) {
    const { code, message: text } = error
    if (typeof code === 'string' && typeof text === 'string') {
      return { id, ok, error: { code, message: text } }
    }
  }
  return undefined
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// JSON reads a number that is too large as Infinity, which it cannot write back.
function isId(value: unknown): value is ControlId {
  return typeof value === 'string' || Number.isFinite(value)
}
