import { describe, expect, it } from 'vitest'
import versionFile from '../../version.json' with { type: 'json' }
import { PLUGIN_API_VERSION, parseManifest, providesApiVersion } from './manifest'

const valid = {
  id: 'word-count',
  name: 'Word count',
  version: '1.2.3',
  apiVersion: PLUGIN_API_VERSION,
  backend: 'dist/backend.js',
  frontend: './dist/frontend.js',
  stylesheet: 'dist/frontend.css'
}

const [major, minor] = PLUGIN_API_VERSION.split('.').map(Number)

/** The valid manifest without one of its fields. */
function without(field: keyof typeof valid): Record<string, unknown> {
  return Object.fromEntries(Object.entries(valid).filter(([key]) => key !== field))
}

describe('PLUGIN_API_VERSION', () => {
  it('is the major and minor of the version file', () => {
    expect(PLUGIN_API_VERSION).toMatch(/^\d+\.\d+$/)
    expect(versionFile.version.split('-')[0]).toBe(PLUGIN_API_VERSION)
  })
})

describe('providesApiVersion', () => {
  it.each([
    ['1.2', '1.2', true],
    ['1.2', '1.1', true],
    ['1.2', '1.3', false],
    ['1.10', '1.9', true],
    ['1.9', '1.10', false],
    ['2.0', '1.0', false],
    ['1.5', '2.0', false]
  ])('for a host of %s and a plugin that needs %s is %j', (provided, required, expected) => {
    expect(providesApiVersion(provided, required)).toBe(expected)
  })
})

describe('parseManifest', () => {
  it('returns a valid manifest', () => {
    expect(parseManifest(valid)).toEqual(valid)
  })

  it.each(['backend', 'frontend', 'stylesheet'] as const)(
    'accepts a manifest without %s',
    (field) => {
      const manifest = parseManifest(without(field))
      expect(manifest).toEqual(without(field))
      expect(manifest).not.toHaveProperty(field)
    }
  )

  it('leaves out fields it does not know', () => {
    expect(parseManifest({ ...valid, homepage: 'https://example.com' })).toEqual(valid)
  })

  it.each(['1.0.0-beta.1', '1.0.0+build.5', '10.20.30'])('accepts version %j', (version) => {
    expect(parseManifest({ ...valid, version }).version).toBe(version)
  })

  it.each([null, undefined, 'text', 5, [valid]])('rejects %j as not an object', (data) => {
    expect(() => parseManifest(data)).toThrow(/must be a JSON object/)
  })

  it.each(['id', 'name', 'version', 'apiVersion'] as const)('rejects a missing %s', (field) => {
    expect(() => parseManifest(without(field))).toThrow(`"${field}"`)
  })

  it.each([
    ['id', ''],
    ['id', 5],
    ['id', 'Word-Count'],
    ['id', '1word'],
    ['id', 'word/count'],
    ['id', 'word-count\n'],
    ['name', ''],
    ['name', '   '],
    ['name', 5],
    ['version', 1],
    ['version', '1.2'],
    ['version', 'latest'],
    ['version', '01.2.3'],
    ['version', '1.2.3-a..b'],
    ['apiVersion', 1],
    ['apiVersion', 1.5],
    ['apiVersion', ''],
    ['apiVersion', '1'],
    ['apiVersion', '1.0.0'],
    ['apiVersion', '1.0-alpha'],
    ['apiVersion', 'v1.0'],
    ['apiVersion', '01.0'],
    ['apiVersion', '1.00'],
    ['apiVersion', '1.0\n'],
    ['backend', ''],
    ['backend', 5],
    ['backend', null],
    ['backend', '/etc/backend.js'],
    ['backend', '../backend.js'],
    ['backend', 'dist/../../backend.js'],
    ['backend', 'C:/backend.js'],
    ['backend', 'dist\\backend.js'],
    ['backend', 'dist/../backend.js'],
    ['backend', '.'],
    ['backend', 'dist/'],
    ['backend', 'dist/.'],
    ['frontend', ''],
    ['frontend', '../frontend.js'],
    ['stylesheet', ''],
    ['stylesheet', '../frontend.css']
  ])('rejects a malformed %s: %j', (field, value) => {
    expect(() => parseManifest({ ...valid, [field]: value })).toThrow(`"${field}"`)
  })

  it.each([
    ['a higher minor', `${major}.${minor + 1}`],
    ['a higher major', `${major + 1}.0`],
    ['a lower major', `${major - 1}.${minor}`]
  ])('rejects an apiVersion with %s, naming both versions', (_what, apiVersion) => {
    expect(() => parseManifest({ ...valid, apiVersion })).toThrow(
      `"apiVersion" ${apiVersion} is not supported; the plugin API here is ${PLUGIN_API_VERSION}`
    )
  })

  it('reports an unsupported apiVersion before fields that version may define differently', () => {
    expect(() => parseManifest({ apiVersion: `${major + 1}.0` })).toThrow(/not supported/)
  })

  it('rejects a manifest with neither a backend nor a frontend', () => {
    const { id, name, version, apiVersion } = valid
    expect(() => parseManifest({ id, name, version, apiVersion })).toThrow(
      /"backend", "frontend" or both/
    )
  })
})
