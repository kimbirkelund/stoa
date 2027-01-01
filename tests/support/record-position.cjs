// Loaded into the backend process before the app (see launchApp). Records where the app placed its
// first window, just before the window is shown. On showing it, macOS moves a window that does not
// fit on the screen, as on a small CI display, so the position afterwards may be another.
const { app } = require('electron')

app.once('browser-window-created', (_event, window) => {
  // Added before the app's own listener, which shows the window.
  window.once('ready-to-show', () => {
    globalThis.placedAt = window.getPosition()
  })
})
