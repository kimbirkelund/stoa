import { createHash } from 'node:crypto'
import { realpath } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'

// Where the control endpoint of a workspace is (RCE-3): any process can compute
// it, to find out whether the workspace is open and to talk to its process.

// The longest address in bytes. For a Unix socket it is the size of `sun_path` less
// the terminating NUL.
function addressLimit(platform: NodeJS.Platform): number {
  if (platform === 'win32') return 256
  return platform === 'linux' ? 107 : 103
}

/**
 * The address of the endpoint of workspace `name`. `configDir` is the resolved configuration
 * directory, see `resolveConfigDir`. Throws if the address is too long for the platform (RCE-4).
 */
export function endpointAddress(
  configDir: string,
  name: string,
  platform: NodeJS.Platform
): string {
  const hash = createHash('sha256').update(configDir).digest('hex').slice(0, 8)
  const key = name.toLowerCase()
  const address =
    platform === 'win32' ? `\\\\.\\pipe\\stoa-${hash}-${key}` : `/tmp/stoa-${hash}/${key}.sock`

  const limit = addressLimit(platform)
  const length = Buffer.byteLength(address)
  if (length > limit) {
    throw new Error(
      `The path of the endpoint of workspace "${name}" is too long: ${length} bytes, at most ${limit} are allowed.`
    )
  }
  return address
}

/**
 * The real path of the configuration directory, so that one directory has one address (RCE-23).
 * Of a directory that does not exist yet, the nearest existing parent is resolved.
 */
export async function resolveConfigDir(configDir: string): Promise<string> {
  const path = resolve(configDir)
  try {
    return await realpath(path)
  } catch (err) {
    const parent = dirname(path)
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT' || parent === path) throw err
    return join(await resolveConfigDir(parent), basename(path))
  }
}
