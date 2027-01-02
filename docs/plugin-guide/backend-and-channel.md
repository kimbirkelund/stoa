# The backend and the channel

The frontend runs in a sandboxed window without Node. What needs files,
processes or [native modules](packaging.md#native-packages) goes in the backend,
which has full Node access (RPL-39) and with it
[the user's full privileges](installing.md#what-you-trust). The two talk over
the plugin's **channel**, whose rules are in
[The channel](../features/plugins/description.md#the-channel). There is one
backend for all windows, and one frontend in each.

## Use Node in TypeScript

A project copied from the example has no types for Node, because the example
does not use it. `npm run typecheck` then fails on
`import { readFile } from 'node:fs/promises'` or on `process`. In your project,
install the types:

```sh
npm install --save-dev @types/node@24
```

Then set `types` to `["node"]` under `compilerOptions` in `tsconfig.json`.
Installing the types is not enough.

The 24 is the major version of Node in the Electron that the app uses, which can
differ from the Node.js on your machine.

The setting applies to the whole project, so the type check no longer notices
when the frontend uses Node, which it does not have.

## Calls and events

| To                                  | Frontend         | Backend       |
| ----------------------------------- | ---------------- | ------------- |
| Ask for something and get an answer | `channel.invoke` | `host.handle` |
| Tell the backend something          | `channel.send`   | `host.on`     |
| Tell one window something           | `channel.on`     | `host.emit`   |

A call that answers and emits, from
[`examples/hello-plugin/src/backend/index.ts`](../../examples/hello-plugin/src/backend/index.ts):

```ts
host.handle('greet', (client, name) => {
  // Arguments come from another process, so check them before use.
  if (typeof name !== 'string' || name === '') throw new Error('A name is required.')
  host.emit(client, 'greeted', `Greeted ${name}`)
  return `Hello, ${name}!`
})
```

And the other end, from
[`examples/hello-plugin/src/frontend/index.tsx`](../../examples/hello-plugin/src/frontend/index.tsx):

```tsx
// `on` returns the function that stops listening, which is what an effect returns to clean up.
useEffect(() => channel.on('greeted', (message) => setEvent(String(message))), [channel])

const send = () => {
  channel.invoke('greet', name).then(
    (greeting) => setAnswer(String(greeting)),
    (error: Error) => setAnswer(`Failed: ${error.message}`)
  )
}
```

What to look out for:

- **Register every handler and listener in `activate`.** It is synchronous, and
  returns an object even when that is empty (RPL-28).
- **`client` is the window that calls.** Keep it to emit to that window later.
  There is no way to emit to all windows at once.
- **Everything arrives as `unknown`.** Check it. TypeScript cannot, since it
  comes from another process.
- **Send plain data.** Functions and DOM nodes make the call fail (RPL-26), and
  an instance of a class loses its methods without a warning.
- **Only the message of an error arrives** at `invoke` (RPL-14). To let the
  frontend tell failures apart, return a value that says what happened.
- **`invoke` has no time limit.** Its promise stays pending for as long as the
  handler's does.
- **A `send` that fails is only logged**, by the backend (RPL-13, RPL-25). Use
  it for what is frequent and needs no answer, as the terminal does for key
  presses.
- **An event nobody listens for is lost.** Start listening before you make the
  call that causes it.
- **All sections of a window share the channel**, so each of them gets every
  event. The hello example keeps it simple: after "Send", every open hello
  section shows the event. The terminal puts the id of its process in each
  event, and a section ignores those of others.

A larger plugin is easier to read when one module turns the channel into an API
of its own. The terminal does that in
[`terminalApi.ts`](../../plugins/terminal/src/frontend/terminalApi.ts).

## Start a process for a section

A process that your backend starts for a section can learn which workspace and
section it belongs to, and can run `stoa`. Start it with the environment that
`host.processEnvironment(nodeId)` returns (RPL-58):

1. In the frontend, take the id that your section type's `create` receives. It
   is the section's node id in the layout.
2. Send it to the backend with the call that starts the process.
3. In the backend, check that it is a string, and pass the environment for it to
   the process you start. Call `processEnvironment` when you start the process,
   not in `activate`: the workspace can be opened after that, and an environment
   built before has no `STOA_WORKSPACE`.

The result is a copy of the backend's environment, which you can add to. It has
`STOA_NODE` set to the id and `STOA_WORKSPACE` set to the workspace's name. In a
packaged app `PATH` starts with the directory that holds `stoa` (RPL-60).

The host does not check that the node exists, so pass only an id that `create`
gave you. A node keeps its id for as long as the app runs, also when it moves
(RWB-23), but not across restarts, so do not store it.

A process that you start without the helper gets neither variable (RPL-61).

## When a window goes away

`host.onClientGone` tells the backend that a window is gone (RPL-18). It is the
place to free what you hold for that window, since its content is not disposed
then. From
[`plugins/terminal/src/backend/index.ts`](../../plugins/terminal/src/backend/index.ts):

```ts
host.onClientGone((client) => sessions.killOwner(client))
```

It is called for every window, also for one that never used your plugin. You can
go on emitting to a window that is gone; nothing happens (RPL-22).

A process of the app opens at most one window, and closing it quits the app, on
every platform
([RWS-16](../features/workspaces/requirements.md#one-window-per-process)), so
your backend is shut down then.

## When the page is reloaded

Reloading a window's page starts the frontend anew: it is imported and activated
again, and what it had in memory is gone. For the backend, nothing has happened:

- `activate` is not called again, and the backend keeps its state.
- `onClientGone` is not called, because the window is still there.
- The `client` is the same as before, so an event meant for the earlier page
  reaches the new one.
- No content was disposed, so nothing told the backend to stop what it was doing
  for that content.

The sections themselves are still there after the reload, with the same ids
(RWB-29). The new page calls `create` for each of them when it is first shown.

If that matters to you, let the frontend send a message when it is activated,
and have the backend free what it holds for that client when it arrives. What
one window sends, messages and calls alike, arrives in the order sent, as the
doc comment of `send` in [`plugin.ts`](../../platform/src/frontend/plugin.ts)
promises. So that message comes before the calls of the new page.

The terminal does not do this yet: after a reload, its earlier processes run on
until the window is closed. That is an
[open seed](../features/terminal/requirements.md#open-seeds-not-yet-specified)
of the terminal, and a client id per page load is one of
[plugins](../features/plugins/requirements.md#open-seeds-not-yet-specified).

## When the app quits

Return a `shutdown` function from `activate` if something would outlive the app,
such as a child process. From
[`plugins/terminal/src/backend/index.ts`](../../plugins/terminal/src/backend/index.ts):

```ts
return {
  // RTM-13, RTM-15: node-pty waits for a process that could not be ended while Node is torn down,
  // so a normal quit would hang. Rejecting makes the host end itself by force, which skips that.
  shutdown: async () => {
    if (!(await sessions.killAll())) throw new Error('A terminal process could not be ended.')
  }
}
```

- By then every window is gone, and `onClientGone` has been called for each
  (RPL-19).
- **There is no time limit.** The app waits until the promise settles, and never
  quits if it does not. Set a limit of your own, as `killAll` in
  [`terminals.ts`](../../plugins/terminal/src/backend/terminals.ts) does.
- **Reject only if something could not be stopped.** The host then ends the
  app's process by force once the other plugins have shut down (RPL-20).
- `shutdown` is not called when the app crashes or is killed.

To test all of this without the app, see
[Testing a plugin](testing.md#the-backend).
