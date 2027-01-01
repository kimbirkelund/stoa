// Loaded into the backend process before the app (see launchApp). Keeps what is logged as errors,
// so that a test can ask for it: reading the output of the process instead would miss what comes
// before the test listens.
const { format } = require('node:util')

const { error } = console
globalThis.loggedErrors = []
console.error = (...args) => {
  globalThis.loggedErrors.push(format(...args))
  error(...args)
}
