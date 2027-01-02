# Architecture

How the source is divided, and which part may depend on which. Terms are defined
in [Definitions](definitions.md).

## The three parts

| Part                 | Lives in        | Package            | Holds                                                                             |
| -------------------- | --------------- | ------------------ | --------------------------------------------------------------------------------- |
| **Platform**         | `platform/`     | `@stoa/plugin-api` | What plugins are built against: the plugin contract, its helpers and theme tokens |
| **Built-in plugins** | `plugins/<id>/` | `stoa-plugin-<id>` | The plugins shipped with the app, one package each                                |
| **App**              | `src/`          | the root package   | The Electron app, which builds the UI around the platform and the plugins         |

The parts are npm workspace packages, with the app as the root package. The
platform holds the contract and what helps a plugin author meet it; the code
that serves the contract, such as routing calls and keeping track of section
contents, belongs to the app.

## Processes

Each workspace runs in an app process of its own, a backend with its window, so
a crash takes down one workspace. A process opens at most one window, and quits
when that window closes, on every platform
([RWS-15, RWS-16](features/workspaces/requirements.md#one-window-per-process)),
so a held workspace is never without a window for longer than it takes to start
or quit. A process holds at most one workspace and at most one process holds a
given workspace
([RWS-5, RWS-6](features/workspaces/requirements.md#one-process-per-workspace)).
There is no single-instance lock: processes for different workspaces run side by
side, and so does a process that shows the launcher, which holds none. All of
them share Electron's user-data directory; only the workspace is exclusive to a
process.

The backend knows which workspace it holds, and listens on that workspace's
[control endpoint](features/control-endpoint/_index.md), a Unix domain socket or
a Windows named pipe. Binding the endpoint is what makes the process the holder.
Its address follows from the configuration directory, the workspace name and the
platform, so any other process can find it without a registry.

```mermaid
sequenceDiagram
  participant B as Backend B
  participant E as Endpoint of "work"
  participant A as Backend A (holds "work")
  B->>E: connect
  E-->>B: accepted
  B->>A: ping
  A-->>B: workspace, pid, protocol, ready
  B->>A: window.focus
  A-->>B: ok
  B->>B: quit, exit code 0
```

If the connection is refused or there is no socket, B tries to take the lock
that a holder keeps for as long as it holds the workspace (RCE-25). Only if B
gets the lock does it bind the endpoint, replacing a socket that a dead process
left behind, and open the workspace itself. If the lock stays taken, a process
holds the workspace but cannot be reached, and B treats the workspace as one
that cannot be opened (RCE-18). On Windows there is no lock, because only one
process can bind a named pipe.

Closing a workspace quits its process, through the same path as any other quit,
which also closes the endpoint.

B quits only after A has answered that it brought its window to the front. If A
does not, B stays and treats the workspace as one that cannot be opened
(RWS-12). The window of a process that holds a workspace shows that workspace
(RWS-11).

## The layout

The [layout](features/workbench/description.md#the-layout) of a workspace, its
tree of tabs and sections, is owned by the backend. A window renders it and
sends operations; it holds only a mirror. The layout lives in the memory of the
process, so it survives a reload of the window and is gone when the process
ends.

- `src/shared/layout.ts` holds the model as pure functions: finding a node,
  applying an operation, the initial layout and `reconcile`. Both processes
  import it, so the logic is written once.
- `src/shared/layoutTypes/tabs.ts` and `src/shared/layoutTypes/sections.ts` hold
  one layout type each: how to reach and replace a node's children, how to
  create a node, and its operations with their parameters. A definition imports
  only types from the app. The model has no operations of its own: it finds the
  node that an operation names and hands it to the node's type.
- `src/shared/params.ts` declares an operation's parameters and checks arguments
  against them.
- `src/backend/layout.ts` is the owner. It holds the state and is the only one
  to give out ids. It applies the operations of a window, and those that start
  in the backend, such as a [command](#commands). The latter return their
  result, and every window gets the new layout with its own last handled
  sequence number.
- `src/frontend/src/layout/useLayout.ts` keeps the mirror in the frontend. The
  workbench receives its layout source as a prop, so stories run it on one in
  memory.

The layout types are internal to the app and not part of the plugin contract.

Three IPC channels connect the two:

| Channel          | Direction            | Carries                                                                            |
| ---------------- | -------------------- | ---------------------------------------------------------------------------------- |
| `layout:get`     | Frontend to backend  | Nothing; answers with the layout                                                   |
| `layout:apply`   | Frontend to backend  | An operation, `{ node, op, args }`, and the window's sequence number for it        |
| `layout:changed` | Backend to frontends | The layout, and the last sequence number that the backend handled from that window |

The window **predicts** its own operations: it applies each to its mirror at
once, because the keyboard and the focus step from what is rendered and cannot
wait for an answer. When `layout:changed` arrives, `reconcile` takes the
backend's layout and applies again the operations that it does not yet
acknowledge. One that no longer applies, because its node is gone, is dropped.
So a late report of the window's own change does not undo a newer one.

The backend acknowledges every operation it has **handled**, including one that
it refused and one that changed nothing. Each time it sends `layout:changed`, at
least to the window that sent the operation. Without that, the operation would
stay pending in the window and be applied again on top of later layouts.

Sequence numbers count the operations of one page, from 1. The preload gives
them, because it lives exactly as long as the page: `apply` returns the number
it sent. The backend resets its number for a window to 0 on `did-navigate`, so
that a reloaded page's new operations are not acknowledged too early.

A window subscribes to `layout:changed` before it asks for `layout:get`, and
ignores the answer once a change has come, which is at least as new. So it
misses no change in between.

An operation that needs a new id is not predicted, because only the backend
gives out ids. Its result shows with the next `layout:changed`, as does a change
that did not come from the window.

```mermaid
sequenceDiagram
  participant W as Window (mirror)
  participant M as Backend (owner)
  W->>M: layout:get
  M-->>W: layout
  W->>W: apply resize to the mirror
  W->>M: layout:apply (resize, 1)
  W->>W: apply focus to the mirror
  W->>M: layout:apply (focus, 2)
  M-->>W: layout:changed (layout, 1)
  W->>W: take the layout, apply focus again
  M-->>W: layout:changed (layout, 2)
  W->>M: layout:apply (add, 3), not predicted
  M-->>W: layout:changed (layout with the new node, 3)
```

## Commands

The actions that other processes can run on an open workspace are
[commands](features/commands/_index.md). A registry in the backend holds them,
and the control endpoint looks a name up there on every request, so commands can
come and go while the process runs. Only `ping`, `commands.list` and
`commands.run` are served by the endpoint itself.

- `src/shared/commands.ts` holds what a command definition is, which commands
  apply to a type of node, and the map from the key commands of the tab control
  and the section deck to commands.
- `src/backend/commands/registry.ts` is the registry: registering and
  unregistering, listing, checking a request and running it. It imports nothing
  of the layout. It learns a node's type through a function it is given,
  `typeOfNode(id)`.
- `src/shared/layoutCommands.ts` makes a command definition of each operation
  that a layout type declares. `src/backend/layoutCommands.ts` registers them,
  and `layout.get`, with handlers that apply the operation through the owner of
  the layout.
- `src/backend/workspaceHolder.ts` registers `window.focus` and
  `workspace.close`.
- `src/backend/commands/windowCommands.ts` registers the commands that act only
  in the window. It sends each to the window and waits for the answer, at most 5
  seconds and only until the process starts to quit.
- `src/frontend/src/commands/frontendCommands.ts` carries out the commands that
  act only in the window, through a handle that the section deck gives.

The layout's commands use the same `register` and `unregister` as any other
source, because layouts are to become a plugin like others. The registry is
internal to the app and not part of the plugin contract.

Keys and clicks do not go through the registry. They reach the backend as
`layout:apply` and end in the same operations.

Two IPC channels serve the window-only commands:

| Channel           | Direction           | Carries                                                           |
| ----------------- | ------------------- | ----------------------------------------------------------------- |
| `commands:run`    | Backend to frontend | A correlation id, the command's id, the node and the arguments    |
| `commands:result` | Frontend to backend | The correlation id, and the result or an error code and a message |

```mermaid
sequenceDiagram
  participant C as Client
  participant E as Control endpoint
  participant R as Registry
  participant L as Layout owner
  participant W as Window
  C->>E: commands.run (sections.add)
  E->>R: run
  R->>L: apply the operation
  L-->>W: layout:changed
  L-->>R: changed, id of the added node
  R-->>E: result
  E-->>C: changed, created
  C->>E: commands.run (sections.enterContent)
  E->>R: run
  R->>W: commands:run
  W-->>R: commands:result, within 5 seconds
  R-->>E: result
  E-->>C: ok
```

## The command-line client

The [command-line client](features/cli/_index.md) is how a script uses Stoa. It
is the Stoa executable run as plain Node (`ELECTRON_RUN_AS_NODE=1`) with an
entry of its own, so it is a separate, short-lived process without a window.

- `src/cli/` holds the client. It is built as a second input of the backend
  build, to `out/backend/cli.js`. It may import from `src/backend/` and
  `src/shared/`, but never `electron`, which does not exist under plain Node.
  The backend in turn takes the client's command words from
  `src/cli/commandWords.ts`, their one definition in TypeScript.
- It reads and creates workspace files itself, with the modules that the backend
  uses, and reaches an open workspace only through its control endpoint.
- To open a workspace, it starts the same executable as an app, detached, and
  sends `ping` until the answer has `ready`. The workbench in the window tells
  the backend when it listens for commands, and the backend clears that when the
  page loads again (RCE-30).
- In development the executable is plain Electron. `./build.ps1 -DoCli` gives
  the client the path of the app in `STOA_APP_PATH`.
- A packaged app ships a launcher, `stoa` or `stoa.cmd`, in `bin` of its
  resources. It runs the client from `app.asar` for a client command and starts
  the app otherwise (RCL-36, RCL-37). Run from `packaging/bin/` of a checkout,
  it uses the build in `out/` and the checkout's Electron (RCL-39).

```mermaid
sequenceDiagram
  participant S as Script
  participant C as Client
  participant B as Backend
  participant W as Window
  S->>C: workspaces open work
  C->>C: resolve the name
  C->>B: start the app, --workspace=work
  C->>B: ping
  B-->>C: ready: false
  W->>B: the workbench listens
  C->>B: ping
  B-->>C: ready: true
  C-->>S: result, exit code 0
```

## Built-in and third-party plugins

The aim is that third parties build plugins the same way the built-in ones are
built. A built-in plugin is therefore an ordinary package: it declares its own
dependencies and depends on the platform by package name. It is built and loaded
the same way as any other: the app's own bundles import no plugin, and one
loader reads every plugin at runtime from the directory that holds it (see
[Loading](#loading)).

## The plugin contract

A plugin is a manifest, `stoa-plugin.json`, with an optional frontend, a
`FrontendPlugin`, and an optional backend, a `BackendPlugin`.
[Plugins](features/plugins/_index.md) specifies the behavior; this section says
which part holds what.

The platform defines the contract. It imports no Electron, and React only in the
React helper:

| Export                      | Holds                                                                                                                        |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `@stoa/plugin-api/shared`   | `PluginManifest`, its validator and `PLUGIN_API_VERSION`; `ClientId`, names and arguments                                    |
| `@stoa/plugin-api/frontend` | `FrontendPlugin`, `FrontendHost`, `FrontendContribution`, `PluginChannel`, `SectionType`, `SectionContext`, `SectionContent` |
| `@stoa/plugin-api/backend`  | `BackendPlugin`, `BackendHost`, `BackendContribution`                                                                        |
| `@stoa/plugin-api/react`    | Optional helper that makes section content from a React render function                                                      |
| `@stoa/plugin-api/testing`  | Loopback that connects a `BackendPlugin` to a `PluginChannel` in memory, for a plugin's tests                                |

The app serves it:

- `src/backend/pluginRouter.ts` activates the backends, gives each its
  `BackendHost`, and routes calls by plugin id and name. It is a pure module:
  the IPC primitives are injected, and it imports no Electron.
- `src/backend/processEnvironment.ts` builds the environment of a
  [process for a node](features/plugins/description.md#processes-for-a-node),
  from the backend's environment, the held workspace, the node id, the launcher
  directory of a packaged app and the platform. It is pure. The router's
  `BackendHost` asks the workspace holder for the name at each call, and
  `src/backend/index.ts` gives the launcher directory and deletes an inherited
  `STOA_WORKSPACE` and `STOA_NODE` at start.
- `src/backend/quitHold.ts` holds the quit until the plugins have shut down. It
  is pure in the same way; `src/backend/index.ts` connects both to Electron.
- `src/preload/index.ts` exposes one generic bridge, `window.stoa.plugins`. It
  knows no plugin.
- `src/shared/pluginIpc.ts` holds what both ends of the bridge agree on; over it
  the window also asks for the manifests of the loaded plugins.
- `src/backend/pluginLoader.ts` finds the plugins, checks their manifests and
  ids and imports the backends. It is pure: file access and `import` are
  injected.
- `src/frontend/src/pluginLoader.ts` imports and activates the frontends, each
  with a `PluginChannel` bound to its id by
  `src/frontend/src/plugins/pluginChannel.ts`, and collects their section types.
- The workbench gives each section's content an element of its own, attaches the
  content when the section is shown and detaches it when it is not.

### Loading

A plugin is loaded from its built files. The build command,
`platform/tools/build-plugin.mjs`, which the packed platform ships as
`stoa-build-plugin`, builds one from a plugin's source, for the built-in plugins
as for a third party's: one bundle each for the backend and the frontend, the
stylesheet, a manifest that names them and the native packages the backend
needs. The built-in plugins are built into `out/plugins/<id>/` and shipped
outside the app's archive.

At startup, after Electron is ready and before the first window opens, the
backend reads the built-in directory, `plugins/` in the user data directory and
each `--plugin-dir`, and activates the plugins' backends. The frontend then asks
for the loaded manifests and imports each plugin's frontend from
`stoa-plugin://<id>/<path>`, and links the stylesheet that the manifest names,
if it names one. The backend registers that scheme before Electron is ready, and
serves from it only files inside the plugin's directory. The window shows the
workbench once the frontends are activated.

A plugin that fails at any of these steps is logged and skipped (see
[rejected plugins](features/plugins/requirements.md#rejected-plugins)).

### Calls between backend and frontend

The bridge uses four fixed IPC channels. `plugin:invoke`, `plugin:send` and
`plugin:event` each carry the plugin id, a name and the arguments. A frontend
never passes the id itself, because its channel is already bound to it.
`plugin:list` takes nothing and returns the manifests of the activated plugins.

`plugin:invoke` always answers with an envelope that holds either the result or
the error's message, and the frontend unwraps it into a result or a rejection.
The handler does not throw, because Electron rewrites the errors that invoke
handlers throw.

```mermaid
sequenceDiagram
  participant FP as FrontendPlugin
  participant CH as PluginChannel (bound to id)
  participant PB as Preload bridge
  participant PR as PluginRouter
  participant BP as BackendPlugin
  FP->>CH: invoke("create", options)
  CH->>PB: plugins.invoke(id, "create", options)
  PB->>PR: plugin:invoke (id, "create", [options])
  PR->>BP: handler(client, options)
  BP-->>PR: result or rejection
  PR-->>CH: success-or-error envelope
  CH-->>FP: promise settles
  BP->>PR: emit(client, "data", payload)
  PR->>PB: plugin:event (id, "data", [payload]), to that window only
  PB->>FP: listener(payload)
```

### Isolation

Content is attached to an element instead of being returned as React nodes, so a
plugin does not have to share any module instance with the app. The cost is that
each React plugin may bring its own copy of React, and that React context and
error boundaries do not cross the boundary.

Frontends run in the sandboxed window. Backends are not sandboxed and have full
Node access.

### Worked example: the terminal

The [terminal](features/terminal/_index.md), in `plugins/terminal/`, is a
built-in plugin with a backend and a frontend. It is written as a third party
would write it: it imports the platform only as `@stoa/plugin-api/...` and
declares its own dependencies, among them `@xterm/xterm` and `node-pty`.

- `stoa-plugin.json` gives the id `terminal` and the entries of the backend and
  the frontend.
- `src/backend/index.ts` default-exports the `BackendPlugin`. It runs the
  sessions on pseudo-terminals, and remembers for each the client id of the
  window that created it, which gets its output and exit. A terminal section's
  session carries the section's node id, and its process gets the environment of
  `host.processEnvironment`.
- `src/frontend/index.ts` default-exports the `FrontendPlugin`. It builds the
  plugin's own terminal API from the `PluginChannel` and contributes the
  terminal section type, whose content it makes with the React helper. Its
  stylesheet defines the defaults of the terminal's own theme tokens under
  `:root`.
- `src/shared/` holds the types of that API and its payloads, which the backend
  and the frontend both use.

The calls between the two are:

| Name     | Kind    | Purpose                                 |
| -------- | ------- | --------------------------------------- |
| `create` | Request | Start a session.                        |
| `kill`   | Request | End a session's process.                |
| `write`  | Message | Send input to a session.                |
| `resize` | Message | Change the size of a session.           |
| `data`   | Event   | Output of a session, to its creator.    |
| `exit`   | Event   | Exit code of a session, to its creator. |

The backend ends a window's sessions when the host reports the window gone
(`onClientGone`). Its `shutdown` resolves once every process has ended and
rejects if one survives, which makes the host end the app by force.

`node-pty` is a native module. The terminal lists it in its `package.json` under
`stoa.nativeDependencies`, so the plugin build leaves it out of the bundle and
copies it into the built plugin's `node_modules/`.

### Changing the contract

A change to the contract, which is the exports of `@stoa/plugin-api`, the
manifest format and the plugin IPC bridge, does all of this in the same change:

- It updates the plugin documentation: [Plugins](features/plugins/_index.md),
  this page and the [plugin guide](plugin-guide/_index.md).
- It raises the version in `platform/version.json`: the minor for an addition,
  the major for a break. Every new exported member carries `@since` (see
  [Versions](#versions)). Until `@stoa/plugin-api` has first been released, a
  contract change does not change the version.
- It regenerates the API reports with `./build.ps1 -DoLint -Fix`.
- It keeps [`examples/hello-plugin/`](../examples/hello-plugin/) passing:
  `./build.ps1 -DoTest -Kinds Example`, which `-Kinds All` does not include.

An app release that loads plugins, or that provides another API version than the
one before, updates the
[App releases](plugin-guide/manifest-and-versioning.md#app-releases) table, and
the statements that no released app loads plugins in
[Getting started](plugin-guide/getting-started.md),
[The development loop](plugin-guide/development.md) and
[Installing a plugin](plugin-guide/installing.md).

## Package layout

The source of the platform and of each plugin is under the package's own `src/`,
split by the process it runs in. A package has only the directories it needs:

- `src/backend/` — the backend.
- `src/frontend/` — the frontend.
- `src/shared/` — code used by both.

The platform also has `src/react/`, the React helper, and `src/testing/`, the
loopback for tests.

The app is split the same way, with `src/preload/` as well. Tests and stories
sit beside the modules they cover (see [Testing strategy](testing.md)).

Packages expose their TypeScript source through `exports` in their
`package.json`. Inside the repository the platform is used as that source: the
root package lists it under `devDependencies`, and it is bundled into the app
and into each plugin. The root package does not depend on the plugin packages,
which are workspace members that are built on their own.

The platform also has `tools/`, which holds the build command.

## Packing the platform

A third party installs the platform as a tarball, which
`scripts/pack-plugin-api.mjs` writes to `out/plugin-api/`. It holds one
JavaScript bundle and one rolled-up declaration file per code entry,
`theme.css`, the build command and the licence, with a `package.json` whose
`exports` name the built files. Packing does not publish it.

[`examples/hello-plugin/`](../examples/hello-plugin/) is a plugin project as a
third party would have it: it depends on the packed `@stoa/plugin-api` and
builds with `stoa-build-plugin`. It is not a workspace member, because a
workspace link would hide the packaging mistakes it exists to catch. The
`Example` test kind builds it outside the repository (see
[Testing strategy](testing.md#the-example-plugin)).

The public surface of each code entry is recorded in a committed report,
`platform/api/<entry>.api.md`. `./build.ps1 -DoLint` fails when a report is
stale, and `./build.ps1 -DoLint -Fix` rewrites it.

## Versions

Nerdbank.GitVersioning reads two version files:

| File                    | Versions                                   | Release tag             |
| ----------------------- | ------------------------------------------ | ----------------------- |
| `version.json`          | The app and the built-in plugins           | `releases/v{version}`   |
| `platform/version.json` | `@stoa/plugin-api` and the plugin contract | `plugin-api/v{version}` |

`platform/version.json` counts only changes under `platform/`. Its major and
minor are the API version (`PLUGIN_API_VERSION`), which is read from the file,
so it needs no nbgv run. Version `1.2` yields packages `1.2.<height>`, so
`@stoa/plugin-api` 1.2.x provides API 1.2.

The committed `package.json` of the platform stays at `0.0.0`; only the packed
copy is stamped, with the version given to the pack script, or `0.0.0-dev`
without one. A release of the app stamps the app version into the manifests of
the built-in plugins.

## Dependency rules

- The **platform** depends on neither the app nor any plugin.
- A **plugin** depends on the platform and its own files, never on the app or
  another plugin. It may also use the third-party packages it declares. It must
  not rely on sharing the app's copy of any of them, React included.
- The **app** may import the platform, but no plugin package.
- The **client**, `src/cli/`, is a part of the app that must not import
  `electron`, directly or through a module of the backend.

One package imports another by package name, never by a relative path. ESLint
checks the static imports and re-exports in `src/`, `platform/` and `plugins/`
against these rules, and holds the fixture plugins of the acceptance tests,
`tests/acceptance/fixtures/*-plugin`, to those for a plugin. It does not check
`examples/`: each example is checked by its own scripts, in the `Example` test
kind. Declaring dependencies is not enough, because npm hoists workspace
packages, so an undeclared import resolves too.
