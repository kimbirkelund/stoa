// Loaded into the backend process before the app. Leaves a file in the configuration directory when
// a window is made, for an app that a test cannot ask because it ends at once.
const { app } = require('electron')
const { writeFileSync } = require('node:fs')
const { join } = require('node:path')

app.once('browser-window-created', () => {
  writeFileSync(join(process.env.STOA_CONFIG_DIR, 'window-was-opened'), '')
})
