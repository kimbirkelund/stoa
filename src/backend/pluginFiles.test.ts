import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { pluginFileUrl } from '../shared/pluginUrl'
import { pluginFilePath, servePluginFile, type FileSystem } from './pluginFiles'

const one = resolve('/plugins/one')
const directories = new Map([
  ['one', one],
  ['two-2', resolve('/plugins/two')]
])

describe('pluginFilePath (RPL-38)', () => {
  it.each([
    ['stoa-plugin://one/frontend.js', join(one, 'frontend.js')],
    ['stoa-plugin://one/dist/a%20b.js?v=1#x', join(one, 'dist', 'a b.js')],
    ['stoa-plugin://one/..hidden/a..js', join(one, '..hidden', 'a..js')],
    ['stoa-plugin://two-2/frontend.js', resolve('/plugins/two/frontend.js')]
  ])('maps %s into the directory of the plugin', (url, path) => {
    expect(pluginFilePath(url, directories)).toBe(path)
  })

  it.each(['frontend.js', './dist/frontend.js', 'dist/a b#1?100%.js', 'é/ø.js'])(
    'finds the file that the URL for %j was made for',
    (path) => {
      expect(pluginFilePath(pluginFileUrl('one', path), directories)).toBe(join(one, path))
    }
  )

  // The URL parser resolves these, which cannot lead above the root of the plugin.
  it.each([
    '../two/backend.js',
    '%2e%2e/two/backend.js',
    '.%2E/two/backend.js',
    'a/../../two/backend.js'
  ])('keeps %s inside the directory', (path) => {
    expect(pluginFilePath(`stoa-plugin://one/${path}`, directories)).toBe(
      join(one, 'two', 'backend.js')
    )
  })

  it.each([
    'stoa-plugin://one/..%2ftwo/backend.js',
    'stoa-plugin://one/%2e%2e%2ftwo/backend.js',
    'stoa-plugin://one/..%5ctwo/backend.js',
    'stoa-plugin://one/..\\two/backend.js',
    'stoa-plugin://one/%2fetc/passwd',
    'stoa-plugin://one/C:/backend.js',
    'stoa-plugin://one/backend.js%00.css',
    'stoa-plugin://one/%ff',
    'stoa-plugin://unknown/backend.js',
    'other://one/backend.js'
  ])('refuses %s', (url) => {
    expect(pluginFilePath(url, directories)).toBeUndefined()
  })
})

describe('servePluginFile', () => {
  /** A file system that holds `paths`, each with the path it is a link to, or its own. */
  function fileSystem(paths: Record<string, string>): FileSystem {
    return {
      realPath: (path) =>
        path in paths ? Promise.resolve(paths[path]) : Promise.reject(new Error('ENOENT')),
      readFile: (path) => Promise.resolve(new TextEncoder().encode(`content of ${path}`))
    }
  }

  it.each([
    ['frontend.js', 'text/javascript'],
    ['frontend.css', 'text/css'],
    ['data.unknown', 'application/octet-stream']
  ])('serves %s as %s, to any origin', async (name, type) => {
    const file = join(one, name)
    const response = await servePluginFile(
      `stoa-plugin://one/${name}`,
      directories,
      fileSystem({ [one]: one, [file]: file })
    )
    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe(type)
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*')
    expect(await response.text()).toBe(`content of ${file}`)
  })

  it('serves a plugin whose directory is itself a link', async () => {
    const target = resolve('/work/one')
    const file = join(target, 'frontend.js')
    const response = await servePluginFile(
      'stoa-plugin://one/frontend.js',
      directories,
      fileSystem({ [one]: target, [join(one, 'frontend.js')]: file })
    )
    expect(await response.text()).toBe(`content of ${file}`)
  })

  it.each([
    ['a link out of the directory', 'link.js'],
    ['a link to a directory whose name starts the same', 'sibling.js'],
    ['a missing file', 'missing.js'],
    ['an encoded way out', '..%2fsecret.js']
  ])('answers 404 for %s (RPL-38)', async (_what, name) => {
    const secret = resolve('/plugins/secret.js')
    const response = await servePluginFile(
      `stoa-plugin://one/${name}`,
      directories,
      fileSystem({
        [one]: one,
        [secret]: secret,
        [join(one, 'link.js')]: secret,
        [join(one, 'sibling.js')]: resolve('/plugins/one-more/backend.js')
      })
    )
    expect(response.status).toBe(404)
    expect(await response.text()).toBe('')
  })
})
