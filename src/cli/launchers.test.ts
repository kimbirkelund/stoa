import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseArgs } from './args'
import { COMMAND_WORDS } from './commandWords'

const launcherDir = join(import.meta.dirname, '../../packaging/bin')
const readLauncher = (name: string): string => readFileSync(join(launcherDir, name), 'utf8')

// RCL-36: the words are written in the client, in its grammar and in both launchers.
describe('the words of the client commands', () => {
  it('are those of the grammar', () => {
    let usage = ''
    try {
      parseArgs([])
    } catch (error) {
      usage = (error as Error).message
    }
    const words = [...usage.matchAll(/^ {2}(\S+)/gm)].map(([, word]) => word)
    expect([...new Set(words)].sort()).toEqual([...COMMAND_WORDS].sort())
  })

  it('are those of stoa', () => {
    const [, branches] = readLauncher('stoa').split('\ncase ${1-} in\n')
    const patterns = [...branches.matchAll(/^ {2}(\S.*)\)$/gm)].map(([, text]) => text)
    const words = patterns.flatMap((text) => text.split(' | ')).filter((word) => word !== '*')
    expect(words.sort()).toEqual([...COMMAND_WORDS].sort())
  })

  it('are those of stoa.cmd', () => {
    const conditions = [...readLauncher('stoa.cmd').matchAll(/^if (.*) goto client\r?$/gm)]
    expect(conditions.map(([, condition]) => condition).sort()).toEqual(
      COMMAND_WORDS.map((word) => `"%STOA_WORD%"=="${word}"`).sort()
    )
  })
})

// RCL-36, RCL-37: the launcher of macOS and Linux, in front of a stand-in for the app's executable.
describe.skipIf(process.platform === 'win32')('stoa', () => {
  let dir: string
  beforeEach(() => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'stoa launcher ')))
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  /** Installs the launcher and the stand-in, which prints how it was run and exits with 3. */
  function install(resources: string, executable: string): string {
    const launcher = join(dir, resources, 'bin/stoa')
    const app = join(dir, executable)
    mkdirSync(dirname(launcher), { recursive: true })
    mkdirSync(dirname(app), { recursive: true })
    copyFileSync(join(launcherDir, 'stoa'), launcher)
    writeFileSync(
      app,
      `#!/bin/sh
printf '%s\\0' "$0" "\${ELECTRON_RUN_AS_NODE-unset}" "\${NODE_OPTIONS-unset}" "$@"
exit 3
`
    )
    chmodSync(app, 0o755)
    return launcher
  }

  function run(launcher: string, args: readonly string[], cwd = dir): unknown {
    const env: NodeJS.ProcessEnv = { ...process.env, NODE_OPTIONS: '--no-warnings' }
    delete env.ELECTRON_RUN_AS_NODE
    const { status, stdout } = spawnSync(launcher, args, { cwd, env, encoding: 'utf8' })
    const [app, asNode, nodeOptions, ...appArgs] = stdout.split('\0').slice(0, -1)
    return { status, app, asNode, nodeOptions, args: appArgs }
  }

  const ofClient = (resources: string, executable: string, args: readonly string[]): unknown => ({
    status: 3,
    app: join(dir, executable),
    asNode: '1',
    nodeOptions: 'unset',
    args: [join(dir, resources, 'app.asar/out/backend/cli.js'), ...args]
  })

  const LINUX = ['opt/My Stoa/resources', 'opt/My Stoa/stoa'] as const
  const AWKWARD = ['a b', '', '*', `"'$HOME\\`, 'line\nbreak', '--', '!']

  describe.each([
    {
      kind: 'macOS',
      layout: ['My Stoa.app/Contents/Resources', 'My Stoa.app/Contents/MacOS/Stoa']
    },
    { kind: 'Linux', layout: LINUX }
  ])('in the layout of $kind', ({ layout: [resources, executable] }) => {
    it.each(COMMAND_WORDS)('runs the client for %s', (word) => {
      const args = [word, ...AWKWARD]
      expect(run(install(resources, executable), args)).toEqual(
        ofClient(resources, executable, args)
      )
    })

    it.each([
      [[]],
      [['', 'run']],
      [['--background', 'workspaces', 'list']],
      [['Run']],
      [['runs']],
      [['--workspace=a b', ...AWKWARD]]
    ])('starts the app for %j', (args) => {
      expect(run(install(resources, executable), args)).toEqual({
        status: 3,
        app: join(dir, executable),
        asNode: 'unset',
        nodeOptions: '--no-warnings',
        args
      })
    })
  })

  it('finds itself through a chain of absolute and relative links', () => {
    const launcher = install(...LINUX)
    mkdirSync(join(dir, 'usr/my bin'), { recursive: true })
    symlinkSync(launcher, join(dir, 'usr/absolute'))
    symlinkSync('../absolute', join(dir, 'usr/my bin/relative'))
    symlinkSync('usr/my bin', join(dir, 'linked'))
    symlinkSync('linked/relative', join(dir, 'stoa'))
    const expected = ofClient(...LINUX, ['run'])
    expect(run(join(dir, 'stoa'), ['run'])).toEqual(expected)
    expect(run('./stoa', ['run'])).toEqual(expected)
  })
})

// RCL-39: the same for a checkout, in front of a stand-in for its Electron.
describe.skipIf(process.platform === 'win32')('stoa of a checkout', () => {
  let root: string
  let launcher: string
  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'stoa checkout ')))
    launcher = join(root, 'packaging/bin/stoa')
    const electron = join(root, 'node_modules/electron')
    mkdirSync(dirname(launcher), { recursive: true })
    mkdirSync(join(electron, 'dist/My App'), { recursive: true })
    copyFileSync(join(launcherDir, 'stoa'), launcher)
    writeFileSync(join(electron, 'path.txt'), 'My App/Electron')
    writeFileSync(
      join(electron, 'dist/My App/Electron'),
      `#!/bin/sh
printf '%s\\0' "\${ELECTRON_RUN_AS_NODE-unset}" "\${NODE_OPTIONS-unset}" \\
  "\${ELECTRON_RENDERER_URL-unset}" "\${STOA_APP_PATH-unset}" "$@"
exit 3
`
    )
    chmodSync(join(electron, 'dist/My App/Electron'), 0o755)
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  function run(args: readonly string[]): unknown {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      NODE_OPTIONS: '--no-warnings',
      ELECTRON_RENDERER_URL: 'http://localhost:5173'
    }
    delete env.ELECTRON_RUN_AS_NODE
    delete env.STOA_APP_PATH
    const { status, stdout } = spawnSync(launcher, args, { cwd: tmpdir(), env, encoding: 'utf8' })
    const [asNode, nodeOptions, rendererUrl, appPath, ...appArgs] = stdout.split('\0').slice(0, -1)
    return { status, asNode, nodeOptions, rendererUrl, appPath, args: appArgs }
  }

  it.each(COMMAND_WORDS)('runs the client of the build for %s', (word) => {
    expect(run([word, 'a b', ''])).toEqual({
      status: 3,
      asNode: '1',
      nodeOptions: 'unset',
      rendererUrl: 'unset',
      appPath: root,
      args: [join(root, 'out/backend/cli.js'), word, 'a b', '']
    })
  })

  it.each([[[]], [['--workspace=a b', 'run']]])('starts the app of the build for %j', (args) => {
    expect(run(args)).toEqual({
      status: 3,
      asNode: 'unset',
      nodeOptions: '--no-warnings',
      rendererUrl: 'unset',
      appPath: 'unset',
      args: [root, ...args]
    })
  })
})
