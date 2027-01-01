import { execFileSync, spawn } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import process from 'node:process'
import { clearInterval, setInterval } from 'node:timers'
import { setImmediate as nextTurn } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL, URL } from 'node:url'
import { PLUGIN_API_VERSION } from '@stoa/plugin-api/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildPlugin, watchPlugin } from './build-plugin.mjs'

const manifest = { id: 'sample', name: 'Sample', version: '1.0.0', apiVersion: '2.0' }

const command = fileURLToPath(new URL('./build-plugin.mjs', import.meta.url))

let directory
let source
let output

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'stoa-build-plugin-'))
  source = join(directory, 'source')
  output = join(directory, 'output')
})
afterEach(() => rmSync(directory, { recursive: true, force: true }))

const writeSource = (files) => writeFiles(source, files)

function writeMinimalSource() {
  writeSource({
    'stoa-plugin.json': { ...manifest, backend: 'backend.js' },
    'package.json': {},
    'backend.js': 'export default 1'
  })
}

function writeFiles(root, files) {
  for (const [path, content] of Object.entries(files)) {
    const file = join(root, path)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content))
  }
}

const readOutput = (path) => readFileSync(join(output, path), 'utf8')

/** The default export of a built module, as plain Node loads it. */
function importDefault(path) {
  const url = JSON.stringify(pathToFileURL(join(output, path)).href)
  const script = `import(${url}).then((module) => console.log(JSON.stringify(module.default)))`
  return JSON.parse(execFileSync(process.execPath, ['-e', script], { encoding: 'utf8' }))
}

describe('buildPlugin', () => {
  it('bundles the backend, leaving native packages beside it', async () => {
    writeSource({
      'stoa-plugin.json': { ...manifest, backend: 'src/backend.ts' },
      'package.json': { stoa: { nativeDependencies: ['native'] } },
      'src/backend.ts': `
        import { sep } from 'node:path'
        import bundled from 'bundled'
        import native from 'native'
        export default { bundled, native, sep } as object`,
      'node_modules/bundled/package.json': { main: 'index.js' },
      'node_modules/bundled/index.js': `module.exports = typeof require('fs').statSync`,
      // Hides its package.json, as many packages do.
      'node_modules/native/package.json': { exports: './index.js' },
      'node_modules/native/index.js': `module.exports = __dirname.split(/[\\\\/]/).slice(-3)`
    })

    await buildPlugin(source, output)

    expect(JSON.parse(readOutput('stoa-plugin.json'))).toEqual({
      ...manifest,
      backend: 'backend.js'
    })
    expect(importDefault('backend.js')).toEqual({
      bundled: 'function',
      native: ['output', 'node_modules', 'native'],
      sep: join('a', 'b')[1]
    })
    expect(existsSync(join(output, 'node_modules', 'bundled'))).toBe(false)
    expect(existsSync(join(output, 'backend.js.map'))).toBe(true)
  })

  it('bundles the frontend for production, with its styles in one file', async () => {
    writeSource({
      'stoa-plugin.json': { ...manifest, frontend: 'src/frontend.ts' },
      'package.json': {},
      'src/frontend.ts': `
        import './a.css'
        import './b.css'
        export default process.env.NODE_ENV`,
      'src/a.css': '.a { color: red }',
      'src/b.css': '.b { color: blue }'
    })

    await buildPlugin(source, output)

    expect(JSON.parse(readOutput('stoa-plugin.json'))).toEqual({
      ...manifest,
      frontend: 'frontend.js',
      stylesheet: 'frontend.css'
    })
    expect(importDefault('frontend.js')).toBe('production')
    expect(readOutput('frontend.js')).not.toContain('process.env')
    expect(readOutput('frontend.css')).toMatch(/\.a[^]*\.b/)
    expect(existsSync(join(output, 'frontend.js.map'))).toBe(true)
  })

  it('bundles one React when a linked package has its own', async () => {
    const linked = join(directory, 'linked')
    const reactFiles = (name) => ({
      'node_modules/react/package.json': { main: 'index.js' },
      'node_modules/react/index.js': `module.exports = '${name}'`
    })
    writeFiles(linked, {
      'package.json': { type: 'module', main: 'index.js' },
      'index.js': `export { default } from 'react'`,
      ...reactFiles('react of the linked package')
    })
    writeSource({
      'stoa-plugin.json': { ...manifest, frontend: 'frontend.js' },
      'package.json': {},
      'frontend.js': `
        import linked from 'linked'
        import react from 'react'
        export default [linked, react]`,
      ...reactFiles('react of the plugin')
    })
    symlinkSync(linked, join(source, 'node_modules', 'linked'), 'junction')

    await buildPlugin(source, output)

    expect(importDefault('frontend.js')).toEqual(['react of the plugin', 'react of the plugin'])
  })

  it('replaces an earlier build', async () => {
    writeMinimalSource()
    await buildPlugin(source, output)
    writeFileSync(join(output, 'stale.js'), '')

    await buildPlugin(source, output)

    expect(existsSync(join(output, 'stale.js'))).toBe(false)
  })

  it.each([
    ['of another major', '99.0'],
    ['of the integer form', 1]
  ])('replaces an earlier build with an apiVersion %s', async (_what, apiVersion) => {
    writeMinimalSource()
    await buildPlugin(source, output)
    writeFiles(output, {
      'stoa-plugin.json': { ...manifest, apiVersion, backend: 'backend.js' },
      'stale.js': ''
    })

    await buildPlugin(source, output)

    expect(JSON.parse(readOutput('stoa-plugin.json')).apiVersion).toBe('2.0')
    expect(existsSync(join(output, 'stale.js'))).toBe(false)
  })

  it.each([
    ['no apiVersion', { apiVersion: undefined }],
    ['an invalid id', { id: 'Not An Id' }],
    ['another entry', { backend: 'index.js' }]
  ])('refuses a directory whose manifest has %s', async (_what, fields) => {
    writeMinimalSource()
    writeFiles(output, {
      'stoa-plugin.json': { ...manifest, backend: 'backend.js', ...fields },
      'package.json': { type: 'module' },
      'backend.js': 'export default 2',
      'backend.js.map': {}
    })

    await expect(buildPlugin(source, output)).rejects.toThrow('is not empty')
    expect(readOutput('backend.js')).toBe('export default 2')
  })

  it.each([
    ['a backend', ['backend'], []],
    ['a frontend', ['frontend'], []],
    ['a backend and a frontend, one with a source map', ['backend', 'frontend'], ['backend']]
  ])('refuses a plugin written by hand, with %s', async (_what, halves, mapped) => {
    writeMinimalSource()
    writeFiles(output, {
      'stoa-plugin.json': {
        ...manifest,
        ...Object.fromEntries(halves.map((half) => [half, `${half}.js`]))
      },
      'package.json': { type: 'module' },
      ...Object.fromEntries(halves.map((half) => [`${half}.js`, 'export default 2'])),
      ...Object.fromEntries(mapped.map((half) => [`${half}.js.map`, {}]))
    })

    await expect(buildPlugin(source, output)).rejects.toThrow('is not empty')
    for (const half of halves) expect(readOutput(`${half}.js`)).toBe('export default 2')
  })

  it('refuses a plugin that needs a newer API, and writes nothing (RPL-55)', async () => {
    const [major, minor] = PLUGIN_API_VERSION.split('.').map(Number)
    const apiVersion = `${major}.${minor + 1}`
    writeMinimalSource()
    writeSource({ 'stoa-plugin.json': { ...manifest, apiVersion, backend: 'backend.js' } })

    const build = buildPlugin(source, output)

    await expect(build).rejects.toThrow(apiVersion)
    await expect(build).rejects.toThrow(PLUGIN_API_VERSION)
    expect(existsSync(output)).toBe(false)
  })

  it('refuses a version that is not semantic, and writes nothing', async () => {
    writeMinimalSource()

    await expect(buildPlugin(source, output, { version: '2.0' })).rejects.toThrow('"version"')
    expect(existsSync(output)).toBe(false)
  })

  it.each(['.', '..'])('refuses to replace the source of the plugin, from %j', async (path) => {
    writeMinimalSource()

    await expect(buildPlugin(source, join(source, path))).rejects.toThrow('would replace')
    expect(existsSync(join(source, 'backend.js'))).toBe(true)
  })

  it('refuses a directory of source inside the plugin', async () => {
    writeSource({
      'stoa-plugin.json': { ...manifest, backend: 'src/backend.js' },
      'package.json': {},
      'src/backend.js': 'export default 1'
    })

    await expect(buildPlugin(source, join(source, 'src'))).rejects.toThrow('is not empty')
    expect(existsSync(join(source, 'src', 'backend.js'))).toBe(true)
  })

  it('refuses a directory that holds other plugins', async () => {
    writeMinimalSource()
    await buildPlugin(source, join(output, 'installed'))

    await expect(buildPlugin(source, output)).rejects.toThrow('is not empty')
    expect(existsSync(join(output, 'installed', 'backend.js'))).toBe(true)
  })

  it('refuses the source of another plugin, although it has a manifest', async () => {
    writeMinimalSource()
    writeFiles(output, {
      'stoa-plugin.json': { ...manifest, backend: 'backend.js' },
      'package.json': { name: 'other', type: 'module' },
      'backend.js': 'export default 2'
    })

    await expect(buildPlugin(source, output)).rejects.toThrow('is not empty')
    expect(readOutput('backend.js')).toBe('export default 2')
  })

  it('can build again after a build that failed', async () => {
    writeMinimalSource()
    writeSource({ 'backend.js': `import './missing.js'` })
    await expect(buildPlugin(source, output)).rejects.toThrow()

    writeMinimalSource()
    await buildPlugin(source, output)

    expect(importDefault('backend.js')).toBe(1)
  })

  it('names a native package that is not installed', async () => {
    writeSource({
      'stoa-plugin.json': { ...manifest, backend: 'backend.js' },
      'package.json': { stoa: { nativeDependencies: ['missing-native'] } },
      'backend.js': 'export default 1'
    })

    await expect(buildPlugin(source, output)).rejects.toThrow('"missing-native"')
  })
})

describe('watchPlugin', { timeout: 60_000 }, () => {
  let watching
  let outcomes
  let errors

  beforeEach(() => {
    // In the plugin's directory, as authors have it.
    output = join(source, 'dist', 'sample')
    writeMinimalSource()
  })
  afterEach(() => watching?.stop())

  function watch(pluginDir = source, outDir = output, options = {}) {
    outcomes = []
    errors = []
    watching = watchPlugin(pluginDir, outDir, {
      ...options,
      logger: {
        log: (line) => outcomes.push(/ (Built|Build failed)/.exec(line)?.[1] ?? line),
        error: (message) => errors.push(message)
      }
    })
  }

  const built = 'Built'
  const failed = 'Build failed'
  const until = (condition) => vi.waitFor(condition, { timeout: 20_000, interval: 10 })
  const untilOutcomes = (...expected) => until(() => expect(outcomes).toEqual(expected))

  it('builds, and again after each change of the source or the manifest', async () => {
    watch(source, output, { version: '2.0.0' })
    await untilOutcomes(built)
    expect(importDefault('backend.js')).toBe(1)

    writeSource({
      'backend.js': `export { default } from './added.js'`,
      'added.js': 'export default 2'
    })
    await untilOutcomes(built, built)
    expect(importDefault('backend.js')).toBe(2)

    writeSource({ 'stoa-plugin.json': { ...manifest, name: 'Renamed', backend: 'backend.js' } })
    await untilOutcomes(built, built, built)
    expect(JSON.parse(readOutput('stoa-plugin.json'))).toEqual({
      ...manifest,
      name: 'Renamed',
      version: '2.0.0',
      backend: 'backend.js'
    })

    await watching.stop()
    expect(existsSync(join(source, '.stoa-build'))).toBe(false)
    expect(errors).toEqual([])
  })

  it.each([
    ['source', { 'backend.js': `import './missing.js'` }, 'missing.js'],
    ['manifest', { 'stoa-plugin.json': '{' }, 'JSON']
  ])('keeps the output and goes on when the %s is broken', async (_what, files, message) => {
    watch()
    await untilOutcomes(built)

    writeSource(files)
    await untilOutcomes(built, failed)
    expect(errors).toEqual([expect.stringContaining(message)])
    expect(importDefault('backend.js')).toBe(1)

    writeMinimalSource()
    writeSource({ 'backend.js': 'export default 3' })
    await until(() => expect(outcomes.at(-1)).toBe(built))
    await until(() => expect(importDefault('backend.js')).toBe(3))
  })

  it('keeps an earlier output when the first build fails', async () => {
    await buildPlugin(source, output)
    writeSource({ 'backend.js': `import './missing.js'` })

    watch()

    await untilOutcomes(failed)
    expect(importDefault('backend.js')).toBe(1)
  })

  it('builds once more after a change during a build', async () => {
    watch()
    // Looks in every turn of the event loop, of which even a short build takes several.
    while (!existsSync(join(source, '.stoa-build', 'sample'))) await nextTurn()
    writeSource({ 'backend.js': 'export default 2' })

    await untilOutcomes(built, built)
    expect(importDefault('backend.js')).toBe(2)
  })

  it.each([
    ['directory', '.git/index'],
    ['file', '.git']
  ])('takes no notice of .git as a %s', async (_what, path) => {
    watch()
    await untilOutcomes(built)

    // A rebuild waits until the files no longer change, so none would come if these writes counted.
    let writes = 0
    const writing = setInterval(() => writeSource({ [path]: `${writes++}` }), 10)
    try {
      writeSource({ 'backend.js': 'export default 2' })
      await untilOutcomes(built, built)
    } finally {
      clearInterval(writing)
    }
    expect(writes).toBeGreaterThan(0)
    expect(importDefault('backend.js')).toBe(2)
  })

  it('replaces what a killed run left of a build', async () => {
    writeSource({ '.stoa-build/sample/backend.js': 'left over' })
    watch()
    await untilOutcomes(built)
    expect(importDefault('backend.js')).toBe(1)
  })

  it.each([
    ['inside the plugin', () => join(source, 'dist', 'sample')],
    ['outside the plugin', () => join(directory, 'built', 'sample')]
  ])('writes source maps that name the sources, with the output %s', async (_what, path) => {
    output = path()
    watch()
    await untilOutcomes(built)
    writeSource({ 'backend.js': 'export default 2' })
    await untilOutcomes(built, built)

    const { sources } = JSON.parse(readOutput('backend.js.map'))
    expect(sources.map((file) => realpathSync(resolve(realpathSync(output), file)))).toEqual([
      realpathSync(join(source, 'backend.js'))
    ])
  })

  it('knows its own output when the plugin is reached through a link', async () => {
    const link = join(directory, 'link')
    symlinkSync(source, link, 'junction')
    watch(link, join(link, 'dist', 'sample'))
    await untilOutcomes(built)
    writeSource({ 'backend.js': 'export default 2' })
    await untilOutcomes(built, built)
    expect(importDefault('backend.js')).toBe(2)
  })

  it('leaves alone what has taken the place of its output', async () => {
    watch()
    await untilOutcomes(built)
    rmSync(output, { recursive: true })
    writeFiles(output, { 'notes.txt': 'mine' })

    writeSource({ 'backend.js': 'export default 2' })
    await untilOutcomes(built, failed)
    expect(errors).toEqual([expect.stringContaining('is not empty')])
    expect(readOutput('notes.txt')).toBe('mine')

    rmSync(output, { recursive: true })
    writeSource({ 'backend.js': 'export default 3' })
    await untilOutcomes(built, failed, built)
    expect(importDefault('backend.js')).toBe(3)
  })

  // Neither Windows nor root is kept from removing a file by the mode of its directory.
  it.skipIf(process.platform === 'win32' || process.getuid() === 0)(
    'replaces its output after a removal that failed half-way',
    async () => {
      watch()
      await untilOutcomes(built)
      const locked = join(output, 'locked')
      writeFiles(locked, { 'file.txt': '' })
      chmodSync(locked, 0o555)
      try {
        writeSource({ 'backend.js': 'export default 2' })
        await untilOutcomes(built, failed)
      } finally {
        chmodSync(locked, 0o755)
      }
      // Whether the manifest is gone by then depends on the order of removal.
      rmSync(join(output, 'stoa-plugin.json'), { force: true })

      writeSource({ 'backend.js': 'export default 3' })
      await untilOutcomes(built, failed, built)
      expect(importDefault('backend.js')).toBe(3)
      expect(existsSync(locked)).toBe(false)
    }
  )

  it('refuses a directory that holds something else', () => {
    writeFiles(output, { 'notes.txt': 'mine' })
    expect(() => watch()).toThrow('is not empty')
    expect(readOutput('notes.txt')).toBe('mine')
  })
})

// In plain Node, which resolves the tool's own imports more strictly than Vitest does.
describe('the command', () => {
  const run = (...args) =>
    execFileSync(process.execPath, [command, ...args], { encoding: 'utf8', stdio: 'pipe' })

  it('builds a plugin with the version of its manifest', () => {
    writeMinimalSource()

    run(source, output)

    expect(JSON.parse(readOutput('stoa-plugin.json'))).toEqual({
      ...manifest,
      backend: 'backend.js'
    })
  })

  it('gives the built manifest the version of --version', () => {
    writeMinimalSource()

    run(source, output, '--version', '2.3.4-beta.1')

    expect(JSON.parse(readOutput('stoa-plugin.json')).version).toBe('2.3.4-beta.1')
  })

  it('watches with --watch until it is interrupted', { timeout: 60_000 }, async () => {
    writeMinimalSource()
    output = join(source, 'dist', 'sample')
    const child = spawn(process.execPath, [
      command,
      source,
      output,
      '--watch',
      '--version',
      '2.3.4'
    ])
    const ended = new Promise((resolve) => child.on('exit', (...how) => resolve(how)))
    try {
      let printed = ''
      child.stdout.on('data', (data) => (printed += data))
      const untilBuilds = (count) =>
        vi.waitFor(() => expect(printed.match(/Built/g)).toHaveLength(count), { timeout: 20_000 })
      await untilBuilds(1)
      writeSource({ 'backend.js': 'export default 2' })
      await untilBuilds(2)
      expect(importDefault('backend.js')).toBe(2)
      expect(JSON.parse(readOutput('stoa-plugin.json')).version).toBe('2.3.4')

      child.kill('SIGINT')
      // Windows has no signals: there, this ends the process without telling it.
      if (process.platform !== 'win32') expect(await ended).toEqual([0, null])
    } finally {
      child.kill('SIGKILL')
      await ended
    }
  })

  it('shows its usage when a directory is missing', () => {
    expect(() => run(source)).toThrow('Usage: stoa-build-plugin')
  })
})
