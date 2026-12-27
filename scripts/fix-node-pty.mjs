// node-pty 1.1.0 publishes its macOS `spawn-helper` without the executable bit,
// so every spawn fails with "posix_spawnp failed." This sets the bit after each
// install. Remove it, and the `postinstall` script in package.json, once a
// stable node-pty release ships the helper as executable.
import { chmodSync, existsSync } from 'node:fs'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'

if (process.platform === 'darwin') {
  for (const arch of ['arm64', 'x64']) {
    const helper = fileURLToPath(
      new URL(`../node_modules/node-pty/prebuilds/darwin-${arch}/spawn-helper`, import.meta.url)
    )
    if (!existsSync(helper)) {
      throw new Error(`node-pty's spawn-helper was not found at ${helper}.`)
    }
    chmodSync(helper, 0o755)
  }
}
