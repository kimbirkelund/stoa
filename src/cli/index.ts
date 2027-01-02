// The entry of the command-line client: the Stoa executable run as plain Node (RCL-1).
import { endpointAddress, resolveConfigDir } from '../backend/endpoint'
import { configDir } from '../backend/workspaces'
import { parseArgs, wantsJson } from './args'
import { formatError, formatResult, type Output } from './format'
import { runInvocation, type ClientHost } from './run'
import { startApp } from './startApp'

const host: ClientHost = {
  endpointOf: async (name) =>
    endpointAddress(await resolveConfigDir(configDir()), name, process.platform),
  startApp
}

async function main(argv: readonly string[]): Promise<Output> {
  const json = wantsJson(argv)
  try {
    return formatResult(await runInvocation(parseArgs(argv), host), json)
  } catch (error) {
    return formatError(error, json)
  }
}

/** Resolves when the text has left the process, or cannot because its reader has gone. */
function write(stream: NodeJS.WriteStream, text: string): Promise<void> {
  stream.on('error', () => {})
  return new Promise((resolve) => stream.write(text, () => resolve()))
}

void main(process.argv.slice(2)).then(async ({ stdout, stderr, exitCode }) => {
  await Promise.all([write(process.stdout, stdout), write(process.stderr, stderr)])
  process.exit(exitCode)
})
