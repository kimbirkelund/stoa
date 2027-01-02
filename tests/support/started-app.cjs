// The entry that the command-line client is given for the app in the system tests (see runCli): the
// app itself, connected to the test for as long as it runs. That is how the test knows each app that
// the client started, also one that never answers on its endpoint. The app ends when the connection
// does, or when there is no test to connect to, so none outlives the test.
const { connect } = require('node:net')
const { join } = require('node:path')

const socket = connect(Number(process.env.STOA_TEST_APPS_PORT), '127.0.0.1')
socket.on('connect', () => socket.write(`${process.pid}\n`))
// `close` follows.
socket.on('error', () => {})
socket.on('close', () => process.kill(process.pid, 'SIGKILL'))
socket.unref()

require(join(__dirname, '../../out/backend/index.js'))
