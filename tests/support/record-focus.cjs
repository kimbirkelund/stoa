// Loaded into the backend process before the app (see launchApp). Records every call that asks for
// the focus, as a test that listens from later on misses those made at startup. Whether the focus
// is given is up to the window manager, so it is the asking that is recorded.
const { app, BrowserWindow } = require('electron')

globalThis.focusAsked = []
for (const [target, method, name] of [
  [app, 'focus', 'app.focus'],
  [BrowserWindow.prototype, 'show', 'BrowserWindow.show'],
  [BrowserWindow.prototype, 'focus', 'BrowserWindow.focus']
]) {
  const original = target[method]
  target[method] = function (...args) {
    globalThis.focusAsked.push(name)
    return original.apply(this, args)
  }
}
