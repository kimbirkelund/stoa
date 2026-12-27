# Plugins — Requirements

Behavioral requirements for the plugin contract (feature code `PL`). See
[conventions](../../conventions.md) for the ID scheme and [foundations](../../_index.md#foundations)
for `C-*`/`X-*`. Terms (host, manifest, half, content, channel, client id) are defined in
[description](description.md).

## Plugins and their manifest

- **RPL-1 (ubiquitous) — A plugin has a manifest.** The host shall take from a plugin's manifest its
  `id`, `name`, `version` and `apiVersion`, and the entry path of each half it has: `main`, `renderer`
  or both.
- **RPL-2 (unwanted) — Invalid manifest.** If a manifest lacks a required field, has a field that is
  not of the form given in [the manifest](description.md#the-manifest), has an `apiVersion` that the
  host does not support, or names neither a `main` nor a `renderer` entry, then the host shall reject
  the manifest with an error that says what is wrong.
- **RPL-3 (ubiquitous) — One id, two halves.** The host shall identify a plugin by a single id, shared
  by its manifest, its renderer half and its main half, and shall accept a plugin that has only one of
  the halves.
- **RPL-23 (unwanted) — Conflicting plugin id.** If the id of a plugin's half differs from the id in
  its manifest, or a plugin's id is already in use by another plugin, then the host shall refuse to
  activate the plugin, with an error that names the id.
- **RPL-27 (unwanted) — A built-in plugin cannot be activated.** If a built-in plugin cannot be
  activated, then the host shall stop with an error and activate none of the built-in plugins after it.
- **RPL-4 (ubiquitous) — Built-in plugins are registered statically.** The app shall activate the
  built-in plugins from lists that are fixed when the app is built, through the same contract as any
  other plugin.
- **RPL-21 (unwanted) — Unknown manifest field.** If an otherwise valid manifest has a field that the
  contract does not define, then the host shall ignore that field and accept the manifest.
- **RPL-28 (unwanted) — Main half returns no contribution.** If the `activate` of a main half returns
  something other than a contribution, such as nothing, a promise, or an object whose `shutdown` is not
  a function, then the host shall refuse to activate the plugin, with an error that names its id.

## Contributions

- **RPL-5 (event) — Section types.** When the host activates a renderer half, the host shall give it
  the plugin's channel and make every section type it contributes available to the workbench (RWB-14).
- **RPL-6 (event) — Content removes its section.** When content calls `remove()` on the context it was
  created with, the host shall remove that content's section (RWB-10).

## Content

The host-side rules for content are RWB-13 to RWB-19 in the
[Workbench](../workbench/requirements.md#section-types-and-content), and RSD-30 and RSD-31 in the
[Section deck](../section-deck/requirements.md). The requirements here say how the host applies them
through the contract.

- **RPL-7 (event) — Attach.** When a section is shown, the host shall call its content's `attach` with
  an element that is in the page and that the host provides for that content alone.
- **RPL-8 (event) — Detach.** When a section is no longer shown, the host shall call its content's
  `detach`. When the section is shown again, the host shall attach the same content again (RWB-17).
- **RPL-9 (event) — Dispose.** When a section's content is to be disposed (RWB-18), the host shall
  call the content's `dispose` once, after `detach` if the content is attached, and call nothing on
  the content afterwards. The host shall not dispose content because it was detached.
- **RPL-10 (unwanted) — Error in React content.** If the tree rendered by content made with the React
  helper throws, then the helper shall show a fallback inside that content's container.
- **RPL-30 (unwanted) — Content cannot be created.** If a section type's `create` throws or returns
  nothing, then the host shall log the error, show in that section a message and a "Remove section"
  button, and not try to create the content again. The other sections shall be unaffected.

## Channel

- **RPL-11 (ubiquitous) — Scoped to the plugin.** The host shall give each renderer half a channel
  bound to its own plugin id, which reaches only that plugin's main half and receives only that
  plugin's events.
- **RPL-12 (unwanted) — Unknown plugin id.** If a request or message carries a plugin id that is not
  that of an activated main half, then the host shall call no handler. It shall reject the caller's
  promise for a request, and drop and log a message without throwing.
- **RPL-13 (unwanted) — Unknown name.** If a request or message carries a name that the addressed
  plugin did not register for that kind of call, then the host shall call no handler. It shall reject
  the caller's promise for a request, and drop and log a message without throwing.
- **RPL-24 (unwanted) — Name registered twice.** If a main half registers a request handler for a name
  that already has one, or a message listener for a name that already has one, then the host shall
  throw an error to the main half. A renderer half may register several listeners for one event.
- **RPL-14 (event) — Request.** When a renderer half invokes a name, the host shall call the handler
  that the main half registered for it, with the client id of the calling window and the arguments, and
  settle the caller's promise with the handler's result or rejection. A rejection shall be an `Error`
  that carries only the original message of the plugin's error, with nothing added by the transport.
- **RPL-15 (event) — Message.** When a renderer half sends a name, the host shall call the listener
  that the main half registered for it, with the client id of the calling window and the arguments, and
  return no result to the caller. The host shall deliver the messages from one window in the order
  they were sent.
- **RPL-25 (unwanted) — Listener fails.** If a main half's message listener or `onClientGone` callback
  throws or returns a promise that rejects, then the host shall log the error and not propagate it. It
  shall still call the `onClientGone` callbacks of the other plugins.
- **RPL-16 (event) — Event.** When a main half emits a name to a client id, the host shall call the
  listeners that the plugin's renderer half has registered for that name in that window, with the
  arguments. The host shall deliver the events to one window in the order they were emitted, and no
  longer call a listener that has been unsubscribed.
- **RPL-17 (ubiquitous) — Only the addressed window.** The host shall deliver an event to the window
  whose client id it was emitted to, and to no other window.
- **RPL-22 (unwanted) — Event to a window that is gone.** If a main half emits an event to the client
  id of a window that has gone away, then the host shall do nothing.
- **RPL-26 (unwanted) — Value that cannot be cloned.** If an argument or a request's result cannot be
  copied by the structured clone algorithm, then the call shall fail: `invoke` shall reject its
  promise, and `send` and `emit` shall throw to their caller.

## Windows and quitting

- **RPL-18 (event) — A window goes away.** When a window's web contents are destroyed, the host shall
  notify every main half that asked to be told, with the client id of that window.
- **RPL-19 (event) — Quit waits for shutdown.** When the app is about to quit, the host shall call the
  `shutdown` of every main half that has one, and quit only when all of them have settled. The host
  shall call `shutdown` only when every window is gone and the main halves have been notified of it
  (RPL-18).
- **RPL-20 (unwanted) — Shutdown fails.** If the `shutdown` of any main half rejects, then the host
  shall log the failure and, when all of them have settled, end the app's process by force.
- **RPL-29 (state) — No new window while quitting.** While quitting is held, the host shall open
  no new window.

## Open seeds (not yet specified)

- **Loading plugins at runtime**, and what the user sees when a manifest is rejected.
- **Commands and key bindings** contributed by plugins.
- **Content setting its section's title**, and being told when it is collapsed or visible.
- **Workspace data** for plugins.
- **Sandboxing** of main halves.
- **A client id per page load**, instead of one that a window keeps when its page is reloaded.
