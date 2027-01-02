/** The codes that the client adds to those of the endpoint (RCL-9). */
export type ClientErrorCode =
  | 'usage'
  | 'unknown-workspace'
  | 'not-open'
  | 'invalid-name'
  | 'name-taken'
  | 'start-failed'
  | 'unresponsive'

/** A failure that the client itself finds; one that the endpoint answers with is a `ControlError`. */
export class CliError extends Error {
  constructor(
    readonly code: ClientErrorCode,
    message: string
  ) {
    super(message)
    this.name = 'CliError'
  }
}
