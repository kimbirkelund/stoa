import { extname, isAbsolute, join, relative, sep } from 'node:path'
import { PLUGIN_SCHEME } from '../shared/pluginUrl'

/** What serving files needs of the system, injected so that its rules can be tested without files. */
export interface FileSystem {
  /** The path with every symbolic link resolved; rejects when there is no such file. */
  realPath(path: string): Promise<string>
  readFile(path: string): Promise<Uint8Array<ArrayBuffer>>
}

// A module is refused without a JavaScript type, and a stylesheet without a CSS one.
const CONTENT_TYPES: Record<string, string> = {
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.map': 'application/json',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf'
}

/**
 * The file that a `stoa-plugin://<id>/<path>` URL names, given the directory of each plugin by id.
 * Undefined when there is no such plugin or the path leads out of its directory, however that is
 * encoded. Symbolic links are not looked at.
 */
export function pluginFilePath(
  url: string,
  directories: ReadonlyMap<string, string>
): string | undefined {
  const { protocol, host, pathname } = new URL(url)
  const directory = directories.get(host)
  if (protocol !== `${PLUGIN_SCHEME}:` || directory === undefined) return undefined
  let segments: string[]
  try {
    segments = pathname.slice(1).split('/').map(decodeURIComponent)
  } catch {
    return undefined
  }
  // A backslash or colon means something in a Windows path, and a manifest cannot name such a file.
  if (segments.some((segment) => segment === '..' || /[/\\:\0]/.test(segment))) return undefined
  return join(directory, ...segments)
}

/** Answers a request for a file of a plugin, with 404 for all that must not or cannot be served (RPL-38). */
export async function servePluginFile(
  url: string,
  directories: ReadonlyMap<string, string>,
  files: FileSystem
): Promise<Response> {
  // The page has another origin than the plugins: the dev server's or that of a file.
  const headers = { 'Access-Control-Allow-Origin': '*' }
  try {
    const path = pluginFilePath(url, directories)
    const directory = directories.get(new URL(url).host)
    if (path !== undefined && directory !== undefined) {
      const file = await files.realPath(path)
      if (isInside(await files.realPath(directory), file)) {
        const type = CONTENT_TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream'
        return new Response(await files.readFile(file), {
          headers: { ...headers, 'Content-Type': type }
        })
      }
    }
  } catch {
    // No such file, or not one that can be read.
  }
  return new Response(null, { status: 404, headers })
}

function isInside(directory: string, path: string): boolean {
  const way = relative(directory, path)
  return way !== '..' && !way.startsWith(`..${sep}`) && !isAbsolute(way)
}
