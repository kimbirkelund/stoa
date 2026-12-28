import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildPlugin } from './build-plugin.mjs'

const manifest = { id: 'sample', name: 'Sample', version: '1.0.0', apiVersion: '1.0' }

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
    'stoa-plugin.json': { ...manifest, main: 'main.js' },
    'package.json': {},
    'main.js': 'export default 1'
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
  it('bundles the main half, leaving native packages beside it', async () => {
    writeSource({
      'stoa-plugin.json': { ...manifest, main: 'src/main.ts' },
      'package.json': { stoa: { nativeDependencies: ['native'] } },
      'src/main.ts': `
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

    expect(JSON.parse(readOutput('stoa-plugin.json'))).toEqual({ ...manifest, main: 'main.js' })
    expect(importDefault('main.js')).toEqual({
      bundled: 'function',
      native: ['output', 'node_modules', 'native'],
      sep: join('a', 'b')[1]
    })
    expect(existsSync(join(output, 'node_modules', 'bundled'))).toBe(false)
    expect(existsSync(join(output, 'main.js.map'))).toBe(true)
  })

  it('bundles the renderer half for production, with its styles in one file', async () => {
    writeSource({
      'stoa-plugin.json': { ...manifest, renderer: 'src/renderer.ts' },
      'package.json': {},
      'src/renderer.ts': `
        import './a.css'
        import './b.css'
        export default process.env.NODE_ENV`,
      'src/a.css': '.a { color: red }',
      'src/b.css': '.b { color: blue }'
    })

    await buildPlugin(source, output)

    expect(JSON.parse(readOutput('stoa-plugin.json'))).toEqual({
      ...manifest,
      renderer: 'renderer.js',
      stylesheet: 'renderer.css'
    })
    expect(importDefault('renderer.js')).toBe('production')
    expect(readOutput('renderer.js')).not.toContain('process.env')
    expect(readOutput('renderer.css')).toMatch(/\.a[^]*\.b/)
    expect(existsSync(join(output, 'renderer.js.map'))).toBe(true)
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
      'stoa-plugin.json': { ...manifest, renderer: 'renderer.js' },
      'package.json': {},
      'renderer.js': `
        import linked from 'linked'
        import react from 'react'
        export default [linked, react]`,
      ...reactFiles('react of the plugin')
    })
    symlinkSync(linked, join(source, 'node_modules', 'linked'), 'junction')

    await buildPlugin(source, output)

    expect(importDefault('renderer.js')).toEqual(['react of the plugin', 'react of the plugin'])
  })

  it('replaces an earlier build', async () => {
    writeMinimalSource()
    await buildPlugin(source, output)
    writeFileSync(join(output, 'stale.js'), '')

    await buildPlugin(source, output)

    expect(existsSync(join(output, 'stale.js'))).toBe(false)
  })

  it.each(['.', '..'])('refuses to replace the source of the plugin, from %j', async (path) => {
    writeMinimalSource()

    await expect(buildPlugin(source, join(source, path))).rejects.toThrow('would replace')
    expect(existsSync(join(source, 'main.js'))).toBe(true)
  })

  it('refuses a directory of source inside the plugin', async () => {
    writeSource({
      'stoa-plugin.json': { ...manifest, main: 'src/main.js' },
      'package.json': {},
      'src/main.js': 'export default 1'
    })

    await expect(buildPlugin(source, join(source, 'src'))).rejects.toThrow('is not empty')
    expect(existsSync(join(source, 'src', 'main.js'))).toBe(true)
  })

  it('refuses a directory that holds other plugins', async () => {
    writeMinimalSource()
    await buildPlugin(source, join(output, 'installed'))

    await expect(buildPlugin(source, output)).rejects.toThrow('is not empty')
    expect(existsSync(join(output, 'installed', 'main.js'))).toBe(true)
  })

  it('refuses the source of another plugin, although it has a manifest', async () => {
    writeMinimalSource()
    writeFiles(output, {
      'stoa-plugin.json': { ...manifest, main: 'main.js' },
      'package.json': { name: 'other', type: 'module' },
      'main.js': 'export default 2'
    })

    await expect(buildPlugin(source, output)).rejects.toThrow('is not empty')
    expect(readOutput('main.js')).toBe('export default 2')
  })

  it('can build again after a build that failed', async () => {
    writeMinimalSource()
    writeSource({ 'main.js': `import './missing.js'` })
    await expect(buildPlugin(source, output)).rejects.toThrow()

    writeMinimalSource()
    await buildPlugin(source, output)

    expect(importDefault('main.js')).toBe(1)
  })

  it('names a native package that is not installed', async () => {
    writeSource({
      'stoa-plugin.json': { ...manifest, main: 'main.js' },
      'package.json': { stoa: { nativeDependencies: ['missing-native'] } },
      'main.js': 'export default 1'
    })

    await expect(buildPlugin(source, output)).rejects.toThrow('"missing-native"')
  })
})
