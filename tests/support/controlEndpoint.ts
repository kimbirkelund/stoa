import { rmSync } from 'fs'
import { dirname } from 'path'
import { ControlClient } from '../../src/backend/controlClient'
import { endpointAddress, resolveConfigDir } from '../../src/backend/endpoint'
import { ControlError } from '../../src/shared/controlProtocol'

/** What an endpoint answered: the result, or the code of the error. */
export type EndpointAnswer = { result: unknown } | { code: string }

/** The address of the endpoint of a workspace, for processes that use `configDir`. */
export async function endpointOf(configDir: string, workspace: string): Promise<string> {
  return endpointAddress(await resolveConfigDir(configDir), workspace, process.platform)
}

/** Sends one request; rejects with the error of the socket if nothing listens. */
export async function askEndpoint(
  configDir: string,
  workspace: string,
  command: string,
  args: Record<string, unknown> = {}
): Promise<EndpointAnswer> {
  const client = await ControlClient.connect(await endpointOf(configDir, workspace))
  try {
    return { result: await client.request(command, args) }
  } catch (error) {
    if (error instanceof ControlError) return { code: error.code }
    throw error
  } finally {
    client.close()
  }
}

/**
 * Removes the directory of the sockets for `configDir`, a directory of a test. Call it while
 * `configDir` still exists, as the address follows from its real path.
 */
export async function removeEndpoints(configDir: string): Promise<void> {
  if (process.platform === 'win32') return
  rmSync(dirname(await endpointOf(configDir, 'any')), { recursive: true, force: true })
}
