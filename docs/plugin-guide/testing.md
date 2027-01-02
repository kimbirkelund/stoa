# Testing a plugin

Test a plugin without the app. `Loopback`, from `@stoa/plugin-api/testing`, runs
the backend in memory and gives you channels to it. Content is an object with an
`attach` function, so a test can show it in an element of its own.

This page follows the tests of the example. In your project, once you have
copied the test files as well, this runs them:

```sh
npm test
```

They need neither the app nor a checkout of Stoa. The example uses vitest, with
jsdom for the content. Nothing depends on that: `Loopback` is a plain class, and
works with any test runner.

## The backend

Give the plugin to a `Loopback`, take the channel of a window, and call it as
the frontend would. From
[`examples/hello-plugin/src/backend/index.test.ts`](../../examples/hello-plugin/src/backend/index.test.ts):

```ts
const window1 = 'window-1' as ClientId
const window2 = 'window-2' as ClientId

it('answers with a greeting', async () => {
  const channel = new Loopback(plugin).channelFor(window1)
  await expect(channel.invoke('greet', 'Ada')).resolves.toBe('Hello, Ada!')
})

it('emits an event to the calling window only', async () => {
  const loopback = new Loopback(plugin)
  const caller = vi.fn()
  const other = vi.fn()
  loopback.channelFor(window1).on('greeted', caller)
  loopback.channelFor(window2).on('greeted', other)

  await loopback.channelFor(window1).invoke('greet', 'Ada')

  expect(caller.mock.calls).toEqual([['Greeted Ada']])
  expect(other).not.toHaveBeenCalled()
})
```

A client id is any string of your choice. `new Loopback(plugin)` activates the
plugin, and throws when `activate` returns no contribution, as the app would
refuse it.

To test what happens when a window is closed, call `dropClient`. From
[`plugins/terminal/src/backend/index.test.ts`](../../plugins/terminal/src/backend/index.test.ts),
where `start` starts a terminal from a window, with a fake process:

```ts
it('takes its own sessions with it (RTM-12)', async () => {
  const first = await start(window1, 'a')
  const second = await start(window2, 'b')
  loopback.dropClient(window1)
  expect(first.kill).toHaveBeenCalledOnce()
  expect(second.kill).not.toHaveBeenCalled()
})
```

`loopback.shutdown()` does what quitting the app does: it drops every window
that is left, then calls the plugin's `shutdown` and settles as that does. The
same file tests that too.

`host.processEnvironment(nodeId)` works in a `Loopback` too. It returns a copy
of the environment of the test, with `STOA_NODE` set to the id and
`STOA_WORKSPACE` set to `loopback`. `PATH` is unchanged. So a test can check
that a process gets the id of its section.

## The content

Activate the frontend with a channel of a `Loopback`, create the content of a
section, and attach it to an element. The test then has the backend and the
frontend of the plugin, connected. From
[`examples/hello-plugin/src/frontend/index.test.tsx`](../../examples/hello-plugin/src/frontend/index.test.tsx):

```tsx
/** Shows a new section, connected to the plugin's own backend. */
beforeEach(async () => {
  const channel = new Loopback(backendPlugin).channelFor('window-1' as ClientId)
  const [sectionType] = plugin.activate({ channel }).sectionTypes
  const content = sectionType.create('section-1', { remove })
  container = document.createElement('div')
  document.body.append(container)
  await act(async () => content.attach(container))
  dispose = () =>
    act(async () => {
      content.detach()
      content.dispose()
    })
})
```

After that it is an ordinary test of a page. The test clicks, and looks at what
`container` shows:

```tsx
it('shows the answer and the event for the name sent', async () => {
  await enterName('Ada')
  await click('Send')
  expect(labelled('Answer').textContent).toBe('Hello, Ada!')
  expect(labelled('Event').textContent).toBe('Greeted Ada')
})
```

- `remove` is a mock function, so a test can check that your button calls it.
- `act` is React's, and waits until React has drawn. Content without React does
  not need it.
- The comment `// @vitest-environment jsdom` at the top of the file gives the
  test a page.
- To test a tab switch, call `detach`, then `attach` with another element.

## What these tests do not show

`Loopback` follows the rules of the app: what crosses is copied, and of an error
only the message arrives. It differs in that messages and events arrive at once,
and in the app a little later. Do not rely on an event being there when `send`
returns.

The tests also run your source, not the build. They do not show that the
manifest is right, that the app accepts the plugin, that the styles fit in, or
that a native package loads. jsdom does no layout, so sizes are 0. For all of
that, run the plugin in the app; see
[The development loop and debugging](development.md).
