import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import process from 'node:process'
import { fileURLToPath, pathToFileURL, URL } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { packPluginApi } from './pack-plugin-api.mjs'

const repository = fileURLToPath(new URL('..', import.meta.url))
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const source = readJson(join(repository, 'platform/package.json'))
const entries = ['backend', 'frontend', 'react', 'shared', 'testing']

// A consumer outside the repository, with the tarball unpacked in its node_modules and the package's
// dependencies linked from the repository, so that nothing is downloaded.
let consumer
let installed
let tarball

beforeAll(async () => {
  consumer = realpathSync(mkdtempSync(join(tmpdir(), 'stoa-pack-plugin-api-')))
  const packed = join(consumer, 'packed')
  mkdirSync(packed)
  writeFileSync(join(packed, 'stoa-plugin-api-0.0.1.tgz'), 'an earlier one')
  tarball = await packPluginApi(packed, { version: '1.0.7-alpha' })

  installed = join(consumer, 'node_modules/@stoa/plugin-api')
  // By relative names: a tar can take the drive letter of a Windows path for a host.
  copyFileSync(tarball, join(consumer, 'package.tgz'))
  execFileSync('tar', ['-xzf', 'package.tgz'], { cwd: consumer })
  mkdirSync(dirname(installed), { recursive: true })
  renameSync(join(consumer, 'package'), installed)
  for (const name of [
    'vite',
    '@vitejs/plugin-react',
    'react',
    'react-dom',
    '@types/react',
    '@types/react-dom'
  ]) {
    const link = join(consumer, 'node_modules', name)
    mkdirSync(dirname(link), { recursive: true })
    symlinkSync(join(repository, 'node_modules', name), link, 'junction')
  }
}, 60_000)
afterAll(() => rmSync(consumer, { recursive: true, force: true }))

function writeConsumer(files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(consumer, path)), { recursive: true })
    writeFileSync(
      join(consumer, path),
      typeof content === 'string' ? content : JSON.stringify(content)
    )
  }
}

const runNode = (...args) =>
  execFileSync(process.execPath, args, { cwd: consumer, encoding: 'utf8', stdio: 'pipe' })

describe('the packed platform', () => {
  it('holds the built entries, the stylesheet, the build command and the licence, and nothing else', () => {
    const files = readdirSync(installed, { recursive: true, withFileTypes: true })
      .filter((file) => file.isFile())
      .map((file) => join(file.parentPath, file.name).slice(installed.length + 1))
      .map((path) => path.replaceAll('\\', '/'))
    expect(files.sort()).toEqual(
      [
        'LICENSE',
        'package.json',
        'theme.css',
        'tools/build-plugin.mjs',
        ...entries.flatMap((entry) => [`dist/${entry}.d.ts`, `dist/${entry}.js`])
      ].sort()
    )
  })

  it('replaces an earlier tarball', () => {
    expect(readdirSync(dirname(tarball))).toEqual([basename(tarball)])
  })

  it('refuses a version that is not semantic, leaving the earlier tarball', async () => {
    await expect(packPluginApi(dirname(tarball), { version: '1.x' })).rejects.toThrow('"1.x"')
    expect(readdirSync(dirname(tarball))).toEqual([basename(tarball)])
  })

  it('has a package.json that names built files and the given version', () => {
    const manifest = readJson(join(installed, 'package.json'))
    expect(manifest).toMatchObject({
      name: '@stoa/plugin-api',
      version: '1.0.7-alpha',
      type: 'module',
      bin: source.bin,
      dependencies: source.dependencies,
      peerDependencies: source.peerDependencies,
      peerDependenciesMeta: source.peerDependenciesMeta
    })
    expect(manifest).not.toHaveProperty('private')
    expect(manifest).not.toHaveProperty('devDependencies')
    expect(manifest.exports).toEqual({
      ...Object.fromEntries(
        entries.map((entry) => [
          `./${entry}`,
          { types: `./dist/${entry}.d.ts`, default: `./dist/${entry}.js` }
        ])
      ),
      './theme.css': './theme.css'
    })
  })

  it('leaves React to the consumer', () => {
    const code = readFileSync(join(installed, 'dist/react.js'), 'utf8')
    expect(code).toMatch(/from ["']react-dom\/client["']/)
    // Not the development form, which a production React does not support.
    expect(code).toMatch(/from ["']react\/jsx-runtime["']/)
    expect(code).not.toContain('jsx-dev-runtime')
  })

  it('has entries that plain Node loads, with the API version', () => {
    const imports = entries.map((entry) => `import '@stoa/plugin-api/${entry}'`).join('\n')
    writeConsumer({
      'load.mjs': `${imports}
        import { PLUGIN_API_VERSION } from '@stoa/plugin-api/shared'
        console.log(PLUGIN_API_VERSION)`
    })
    const { version } = readJson(join(repository, 'platform/version.json'))
    expect(runNode('load.mjs').trim()).toBe(version.split('-')[0])
  })

  it('has declarations that fit together under Node resolution', () => {
    writeConsumer({
      'package.json': { type: 'module' },
      'tsconfig.json': {
        compilerOptions: {
          module: 'NodeNext',
          target: 'ES2022',
          lib: ['ES2022', 'DOM'],
          strict: true,
          noEmit: true,
          types: []
        },
        files: ['consumer.ts']
      },
      'consumer.ts': `
        import type { BackendPlugin } from '@stoa/plugin-api/backend'
        import { reactContent } from '@stoa/plugin-api/react'
        import type { FrontendPlugin } from '@stoa/plugin-api/frontend'
        import { PLUGIN_API_VERSION, type ClientId } from '@stoa/plugin-api/shared'
        import { Loopback } from '@stoa/plugin-api/testing'

        const clients: ClientId[] = []
        const backend: BackendPlugin = {
          id: 'sample',
          activate: (host) => {
            host.on('hello', (client) => void clients.push(client))
            return {}
          }
        }
        export const frontend: FrontendPlugin = {
          id: 'sample',
          activate: () => ({
            sectionTypes: [
              { id: 's', label: 'S', defaultWidth: 1, create: () => reactContent(() => null) }
            ]
          })
        }
        new Loopback(backend).channelFor('window-1' as ClientId).send('hello')
        export const version: string = PLUGIN_API_VERSION
        // @ts-expect-error A client id is not any string.
        clients.push('window-1')`
    })
    const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc')
    let output = ''
    try {
      runNode(tsc, '-p', '.')
    } catch (error) {
      output = error.stdout
    }
    expect(output).toBe('')
  }, 30_000)

  it('has a build command that builds a plugin', async () => {
    writeConsumer({
      'plugin/package.json': {},
      'plugin/stoa-plugin.json': {
        id: 'sample',
        name: 'Sample',
        version: '1.0.0',
        apiVersion: '2.0',
        backend: 'backend.js'
      },
      'plugin/backend.js': `
        import { PLUGIN_API_VERSION } from '@stoa/plugin-api/shared'
        export default PLUGIN_API_VERSION`
    })
    runNode(join(installed, source.bin['stoa-build-plugin']), 'plugin', 'built')

    expect(existsSync(join(consumer, 'built/stoa-plugin.json'))).toBe(true)
    const built = await import(
      /* @vite-ignore */ pathToFileURL(join(consumer, 'built/backend.js')).href
    )
    expect(built.default).toMatch(/^\d+\.\d+$/)
  }, 30_000)
})
