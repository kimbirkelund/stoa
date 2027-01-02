# Plugins — Requirements

Behavioral requirements for the plugin contract (feature code `PL`). See
[conventions](../../conventions.md) for the ID scheme and
[foundations](../../_index.md#foundations) for `C-*`/`X-*`. Terms (host,
manifest, content, channel, client id) are defined in
[description](description.md), backend and frontend in
[Definitions](../../definitions.md).

## Plugins and their manifest

- **RPL-1 (ubiquitous) — A plugin has a manifest.** The host shall take from a
  plugin's manifest its `id`, `name`, `version` and `apiVersion`, the entry path
  of its backend, its frontend or both (`backend`, `frontend`), and the path of
  its `stylesheet` if it has one.
- **RPL-2 (unwanted) — Invalid manifest.** If a manifest lacks a required field,
  has a field that is not of the form given in
  [the manifest](description.md#the-manifest), asks for an API version that the
  host does not serve (RPL-52), or names neither a `backend` nor a `frontend`
  entry, then the host shall reject the manifest with an error that says what is
  wrong.
- **RPL-51 (ubiquitous) — API version of a manifest.** The host shall take a
  manifest's `apiVersion` as the lowest API version the plugin needs, written as
  a string `major.minor` such as `"1.2"`: two whole numbers without leading
  zeros, joined by a dot.
- **RPL-52 (ubiquitous) — At least that version.** The host shall serve a
  manifest's `apiVersion` when its major equals the major of the host's API
  version and its minor, compared as a number, is not above the host's minor,
  and shall not serve it otherwise. The host's API version is the major and
  minor of the version of `@stoa/plugin-api` it is built with.
- **RPL-54 (unwanted) — Malformed API version.** If a manifest's `apiVersion` is
  a number, or is anything else that is not a string of the form in RPL-51, then
  the host shall reject the manifest as invalid, with an error that says what is
  wrong.
- **RPL-3 (ubiquitous) — One id for backend and frontend.** The host shall
  identify a plugin by a single id, shared by its manifest, its frontend and its
  backend, and shall accept a plugin that has only one of the two.
- **RPL-23 (unwanted) — Conflicting plugin id.** If the id of a plugin's backend
  or frontend differs from the id in its manifest, or a plugin's id is already
  in use by another plugin, then the host shall refuse to activate the plugin,
  with an error that names the id.
- **RPL-21 (unwanted) — Unknown manifest field.** If an otherwise valid manifest
  has a field that the contract does not define, then the host shall ignore that
  field and accept the manifest.
- **RPL-28 (unwanted) — Backend returns no contribution.** If the `activate` of
  a backend returns something other than a contribution, such as nothing, a
  promise, or an object whose `shutdown` is not a function, then the host shall
  refuse to activate the plugin, with an error that names its id.

## Discovery and loading

- **RPL-31 (ubiquitous) — Where plugins are discovered.** The host shall look
  for plugins in the plugins directory shipped with the app, whose plugins are
  the **built-in** ones, and in the `plugins` directory in the app's user data
  directory, and shall load what it finds in either in the same way.
- **RPL-32 (optional) — Additional plugins directories.** Where the app is
  started with one or more `--plugin-dir <path>` or `--plugin-dir=<path>`
  arguments, the host shall also look for plugins in each directory so named.
- **RPL-33 (ubiquitous) — What is a plugin.** The host shall treat as a plugin
  each child directory of a plugins directory that holds a `stoa-plugin.json`,
  and ignore everything else there.
- **RPL-34 (unwanted) — No user plugins directory.** If the `plugins` directory
  in the app's user data directory does not exist, then the host shall load the
  plugins of the other directories and log nothing about it.
- **RPL-46 (unwanted) — Plugins directory cannot be read.** If a plugins
  directory named by `--plugin-dir` does not exist, or any plugins directory
  exists but cannot be read, such as a file or a directory without permission,
  then the host shall log its path and load the plugins of the other
  directories.
- **RPL-35 (ubiquitous) — A plugin is loaded as built.** The host shall load a
  plugin from the files in its directory alone, taking the entry modules that
  the manifest names as JavaScript that is ready to run, without compiling them
  or installing dependencies.
- **RPL-36 (optional) — Stylesheet.** Where the manifest of a plugin with a
  frontend names a `stylesheet`, the host shall apply that file in the window
  before it activates the frontend.
- **RPL-37 (event) — Backends first.** When the app starts, the host shall load
  and activate every backend before it opens the first window.
- **RPL-38 (ubiquitous) — A frontend loads only its own files.** The host shall
  serve to the window, under a plugin's id, only files inside that plugin's
  directory, and refuse a request for a path that leads outside it.
- **RPL-39 (ubiquitous) — Backends are not sandboxed.** The host shall run every
  backend, built-in or not, unsandboxed, with full Node access.

## Rejected plugins

A rejected plugin never stops the app.

- **RPL-40 (unwanted) — Plugin with an invalid manifest.** If a plugin's
  `stoa-plugin.json` cannot be read, is not JSON or is rejected (RPL-2) for
  another reason than an API version that the host does not serve (RPL-53), then
  the host shall skip the plugin, log the reason with the plugin's directory and
  load the other plugins.
- **RPL-53 (unwanted) — API version not served.** If a plugin's manifest has an
  `apiVersion` that the host does not serve (RPL-52), then the host shall skip
  the plugin, log with the plugin's directory a message that names both that
  version and the host's API version, and load the other plugins.
- **RPL-42 (unwanted) — Duplicate of a built-in plugin.** If a plugin that is
  not built-in has the id of a built-in plugin, then the host shall load the
  built-in one, skip the other and log its directory.
- **RPL-43 (unwanted) — Duplicate between other plugins.** If two plugins that
  are both built-in, or both not, have the same id, then the host shall load the
  one that comes first, skip the other and log its directory. The `plugins`
  directory in the app's user data directory comes before the `--plugin-dir`
  directories, those come in the order of their arguments, and the plugins of
  one directory come in the order of their directory names.
- **RPL-44 (unwanted) — Backend fails.** If a backend cannot be imported or
  activated, including through RPL-23 and RPL-28, then the host shall skip the
  whole plugin, log the error with the plugin's directory and load the other
  plugins.
- **RPL-47 (unwanted) — Backend takes too long to import.** If the import of a
  backend has not finished within 10 seconds, then the host shall treat that
  backend as one that cannot be imported (RPL-44).
- **RPL-45 (unwanted) — Frontend fails.** If a frontend cannot be imported or
  activated, including through RPL-23, or the stylesheet that its manifest names
  cannot be loaded, then the host shall skip the plugin in the window, offering
  none of its section types, log the error with the plugin's id and load the
  other plugins.

- **RPL-48 (unwanted) — Frontend takes too long to load.** If the import of a
  frontend and the loading of its stylesheet have not both finished within 10
  seconds, then the host shall treat that frontend as failed (RPL-45).
- **RPL-49 (unwanted) — Malformed section type.** If a frontend contributes a
  section type that lacks a string `id`, a string `label`, a finite
  `defaultWidth` or a `create` function, then the host shall treat that frontend
  as failed (RPL-45).
- **RPL-50 (unwanted) — Section type id already in use.** If a frontend
  contributes a section type whose id an earlier plugin has contributed, then
  the host shall treat that frontend as failed (RPL-45). The host shall activate
  the frontends in the order of the loaded manifests.
- **RPL-57 (unwanted) — Reserved section type id.** If a frontend contributes a
  section type with the id `tabs` or `sections`, which name the containers of
  the [layout](../workbench/description.md#the-layout), then the host shall
  treat that frontend as failed (RPL-45).

## Building

- **RPL-55 (unwanted) — Plugin needs a newer API than it is built against.** If
  a plugin's manifest has an `apiVersion` that the API version of the
  `@stoa/plugin-api` it is built against does not serve (RPL-52), such as a
  higher minor, then the build command shall fail with an error that names both
  versions, and write no output.
- **RPL-56 (ubiquitous) — A packed package is enough.** The build command that
  the packed `@stoa/plugin-api` ships shall build a plugin project that depends
  on that package and on nothing else of this repository, and the host shall
  load the result in the same way as any other plugin.

## Contributions

- **RPL-5 (event) — Section types.** When the host activates a frontend, the
  host shall give it the plugin's channel and make every section type it
  contributes available to the workbench (RWB-14).
- **RPL-6 (event) — Content removes its section.** When content calls `remove()`
  on the context it was created with, the host shall remove that content's
  section (RWB-10).

## Content

The host-side rules for content are RWB-13 to RWB-19 in the
[Workbench](../workbench/requirements.md#section-types-and-content), and RSD-30
and RSD-31 in the [Section deck](../section-deck/requirements.md). The
requirements here say how the host applies them through the contract.

- **RPL-7 (event) — Attach.** When a section is shown, the host shall call its
  content's `attach` with an element that is in the page and that the host
  provides for that content alone.
- **RPL-8 (event) — Detach.** When a section is no longer shown, the host shall
  call its content's `detach`. When the section is shown again, the host shall
  attach the same content again (RWB-17).
- **RPL-9 (event) — Dispose.** When a section's content is to be disposed
  (RWB-18), the host shall call the content's `dispose` once, after `detach` if
  the content is attached, and call nothing on the content afterwards. The host
  shall not dispose content because it was detached.
- **RPL-10 (unwanted) — Error in React content.** If the tree rendered by
  content made with the React helper throws, then the helper shall show a
  fallback inside that content's container.
- **RPL-30 (unwanted) — Content cannot be created.** If a section type's
  `create` throws or returns nothing, then the host shall log the error, show in
  that section a message and a "Remove section" button, and not try to create
  the content again. The other sections shall be unaffected.

## Channel

- **RPL-11 (ubiquitous) — Scoped to the plugin.** The host shall give each
  frontend a channel bound to its own plugin id, which reaches only that
  plugin's backend and receives only that plugin's events.
- **RPL-12 (unwanted) — Unknown plugin id.** If a request or message carries a
  plugin id that is not that of an activated backend, then the host shall call
  no handler. It shall reject the caller's promise for a request, and drop and
  log a message without throwing.
- **RPL-13 (unwanted) — Unknown name.** If a request or message carries a name
  that the addressed plugin did not register for that kind of call, then the
  host shall call no handler. It shall reject the caller's promise for a
  request, and drop and log a message without throwing.
- **RPL-24 (unwanted) — Name registered twice.** If a backend registers a
  request handler for a name that already has one, or a message listener for a
  name that already has one, then the host shall throw an error to the backend.
  A frontend may register several listeners for one event.
- **RPL-14 (event) — Request.** When a frontend invokes a name, the host shall
  call the handler that the backend registered for it, with the client id of the
  calling window and the arguments, and settle the caller's promise with the
  handler's result or rejection. A rejection shall be an `Error` that carries
  only the original message of the plugin's error, with nothing added by the
  transport.
- **RPL-15 (event) — Message.** When a frontend sends a name, the host shall
  call the listener that the backend registered for it, with the client id of
  the calling window and the arguments, and return no result to the caller. The
  host shall deliver the messages from one window in the order they were sent.
- **RPL-25 (unwanted) — Listener fails.** If a backend's message listener or
  `onClientGone` callback throws or returns a promise that rejects, then the
  host shall log the error and not propagate it. It shall still call the
  `onClientGone` callbacks of the other plugins.
- **RPL-16 (event) — Event.** When a backend emits a name to a client id, the
  host shall call the listeners that the plugin's frontend has registered for
  that name in that window, with the arguments. The host shall deliver the
  events to one window in the order they were emitted, and no longer call a
  listener that has been unsubscribed.
- **RPL-17 (ubiquitous) — Only the addressed window.** The host shall deliver an
  event to the window whose client id it was emitted to, and to no other window.
- **RPL-22 (unwanted) — Event to a window that is gone.** If a backend emits an
  event to the client id of a window that has gone away, then the host shall do
  nothing.
- **RPL-26 (unwanted) — Value that cannot be cloned.** If an argument or a
  request's result cannot be copied by the structured clone algorithm, then the
  call shall fail: `invoke` shall reject its promise, and `send` and `emit`
  shall throw to their caller.

## Processes for a node

The two variables are `STOA_WORKSPACE` and `STOA_NODE`.

- **RPL-58 (event) — Environment for a node's process.** When a backend asks its
  host for the process environment of a node id (`processEnvironment`), the host
  shall return a copy of the backend's environment with `STOA_WORKSPACE` set to
  the stored name of the held workspace and `STOA_NODE` set to that id. The host
  shall not check that a node with that id exists.
- **RPL-59 (unwanted) — No workspace held.** If the process holds no workspace,
  then the host shall leave `STOA_WORKSPACE` out of that environment.
- **RPL-60 (ubiquitous) — The `stoa` command on `PATH`.** The host shall put the
  directory of the app's launcher first on `PATH` in that environment:
  `<resources>/bin` when the app is packaged (RCL-35), and the checkout's
  `packaging/bin` in development (RCL-39). On Windows the host shall find the
  existing `PATH` variable ignoring casing.
- **RPL-61 (event) — Inherited values are cleared.** When the app starts, the
  backend shall delete `STOA_WORKSPACE` and `STOA_NODE` from its own
  environment, before it activates any plugin's backend.

## Windows and quitting

- **RPL-18 (event) — A window goes away.** When a window's web contents are
  destroyed, the host shall notify every backend that asked to be told, with the
  client id of that window.
- **RPL-19 (event) — Quit waits for shutdown.** When the app is about to quit,
  the host shall call the `shutdown` of every backend that has one, and quit
  only when all of them have settled. The host shall call `shutdown` only when
  every window is gone and the backends have been notified of it (RPL-18).
- **RPL-20 (unwanted) — Shutdown fails.** If the `shutdown` of any backend
  rejects, then the host shall log the failure and, when all of them have
  settled, end the app's process by force.
- **RPL-29 (state) — No new window while quitting.** While quitting is held, the
  host shall open no new window.

## Open seeds (not yet specified)

- **What the user sees** when a plugin is rejected; today it is only logged.
- **Reloading a plugin** without restarting the app.
- **Commands and key bindings** contributed by plugins.
- **Content setting its section's title**, and being told when it is collapsed
  or visible.
- **Workspace data** for plugins.
- **Sandboxing** of backends.
- **A client id per page load**, instead of one that a window keeps when its
  page is reloaded.
