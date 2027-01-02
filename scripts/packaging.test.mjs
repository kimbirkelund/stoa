import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

const root = join(import.meta.dirname, '..')
const read = (...path) => readFileSync(join(root, ...path), 'utf8').replaceAll('\r\n', '\n')
const config = parse(read('electron-builder.yml'))

// RCL-35
describe('the launcher in the package', () => {
  it.each([
    ['mac', 'stoa'],
    ['linux', 'stoa'],
    ['win', 'stoa.cmd']
  ])('is shipped for %s as %s', (platform, launcher) => {
    const from = `packaging/bin/${launcher}`
    expect(config[platform].extraResources).toEqual([{ from, to: `bin/${launcher}` }])
    expect(existsSync(join(root, from))).toBe(true)
  })
})

// RCL-38. A custom script replaces electron-builder's own entirely. So if this fails after an update
// of electron-builder, take its change over into the script in packaging/deb.
describe('the scripts of the deb', () => {
  it.each([
    ['afterInstall', 'after-install.tpl'],
    ['afterRemove', 'after-remove.tpl']
  ])('%s differs from the default only in the target of the link', (option, name) => {
    const byDefault = read('node_modules/app-builder-lib/templates/linux', name)
    const expected = byDefault.replaceAll(
      "'/opt/${sanitizedProductName}/${executable}'",
      "'/opt/${sanitizedProductName}/resources/bin/stoa'"
    )
    expect(expected).not.toBe(byDefault)
    expect(read(config.deb[option])).toBe(expected)
  })
})
