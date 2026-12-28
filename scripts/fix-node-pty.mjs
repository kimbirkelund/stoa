// node-pty 1.1.0 publishes its macOS `spawn-helper` without the executable bit,
// so every spawn fails with "posix_spawnp failed." This sets the bit after each
// install. Remove it, and the `postinstall` script in package.json, once a
// stable node-pty release ships the helper as executable.
import { chmodSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { URL } from 'node:url'

if (process.platform === 'darwin') {
  // The terminal plugin is what depends on node-pty, so look from there.
  const terminal = createRequire(new URL('../plugins/terminal/package.json', import.meta.url))
  const nodePty = dirname(terminal.resolve('node-pty/package.json'))
  for (const arch of ['arm64', 'x64']) {
    const helper = join(nodePty, 'prebuilds', `darwin-${arch}`, 'spawn-helper')
    if (!existsSync(helper)) {
      throw new Error(`node-pty's spawn-helper was not found at ${helper}.`)
    }
    chmodSync(helper, 0o755)
  }
}
