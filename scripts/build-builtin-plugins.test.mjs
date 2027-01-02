import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildBuiltinPlugins } from './build-builtin-plugins.mjs'

let directory
let source
let output

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'stoa-build-builtin-plugins-'))
  source = join(directory, 'plugins')
  output = join(directory, 'out')
  writePlugin('one', '0.0.0')
  writePlugin('two', '0.1.0')
})
afterEach(() => rmSync(directory, { recursive: true, force: true }))

function writePlugin(id, version) {
  const root = join(source, `${id}-directory`)
  mkdirSync(root, { recursive: true })
  const manifest = { id, name: id, version, apiVersion: '1.0', backend: 'backend.js' }
  writeFileSync(join(root, 'stoa-plugin.json'), JSON.stringify(manifest))
  writeFileSync(join(root, 'package.json'), '{}')
  writeFileSync(join(root, 'backend.js'), 'export default 1')
}

const builtVersion = (id) =>
  JSON.parse(readFileSync(join(output, id, 'stoa-plugin.json'), 'utf8')).version

describe('buildBuiltinPlugins', () => {
  it('gives every plugin the version', async () => {
    await buildBuiltinPlugins(source, output, { version: '2.3.4-alpha.g0a1b2c3' })
    expect(['one', 'two'].map(builtVersion)).toEqual([
      '2.3.4-alpha.g0a1b2c3',
      '2.3.4-alpha.g0a1b2c3'
    ])
  })

  it('keeps the versions of the manifests without one', async () => {
    await buildBuiltinPlugins(source, output)
    expect(['one', 'two'].map(builtVersion)).toEqual(['0.0.0', '0.1.0'])
  })

  // What a release passes on when computing the version failed.
  it('refuses an empty version', async () => {
    await expect(buildBuiltinPlugins(source, output, { version: '' })).rejects.toThrow('"version"')
  })

  it('removes plugins that no longer exist, and skips directories without a manifest', async () => {
    mkdirSync(join(output, 'gone'), { recursive: true })
    mkdirSync(join(source, 'leftover'))

    await buildBuiltinPlugins(source, output)

    expect(existsSync(join(output, 'gone'))).toBe(false)
    expect(existsSync(join(output, 'one', 'backend.js'))).toBe(true)
  })
})
