# Architecture

How the source is divided, and which part may depend on which. Terms are defined in
[Definitions](definitions.md).

## The three parts

| Part                 | Lives in        | Package            | Holds                                                                             |
| -------------------- | --------------- | ------------------ | --------------------------------------------------------------------------------- |
| **Platform**         | `platform/`     | `@stoa/plugin-api` | What plugins are built against: the plugin contract, its helpers and theme tokens |
| **Built-in plugins** | `plugins/<id>/` | `stoa-plugin-<id>` | The plugins shipped with the app, one package each                                |
| **App**              | `src/`          | the root package   | The Electron app, which builds the UI around the platform and the plugins         |

The parts are npm workspace packages, with the app as the root package. The platform holds the
contract and what helps a plugin author meet it; the code that serves the contract, such as routing
calls and keeping track of section contents, belongs to the app.

The terminal section type is still part of the app.

## Built-in and third-party plugins

The aim is that third parties build plugins the same way the built-in ones are built. A built-in
plugin is therefore an ordinary package: it declares its own dependencies and depends on the platform
by package name. Loading plugins at runtime is not supported yet; the app registers the built-in ones
statically.

## The plugin contract

A plugin is a manifest, `stoa-plugin.json`, and up to two halves: a `RendererPlugin` in the window and
a `MainPlugin` in the main process. [Plugins](features/plugins/_index.md) specifies the behavior; this
section says which part holds what.

The platform defines the contract. It imports no Electron, and React only in the React helper:

| Export                      | Holds                                                                                                                        |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `@stoa/plugin-api/shared`   | `PluginManifest` and its validator, `ClientId`, the types of names and arguments                                             |
| `@stoa/plugin-api/renderer` | `RendererPlugin`, `RendererHost`, `RendererContribution`, `PluginChannel`, `SectionType`, `SectionContext`, `SectionContent` |
| `@stoa/plugin-api/main`     | `MainPlugin`, `MainHost`, `MainContribution`                                                                                 |
| `@stoa/plugin-api/react`    | Optional helper that makes section content from a React render function                                                      |
| `@stoa/plugin-api/testing`  | Loopback that connects a `MainPlugin` to a `PluginChannel` in memory, for a plugin's tests                                   |

The app serves it:

- `src/main/pluginRouter.ts` activates the main halves, gives each its `MainHost`, and routes calls by
  plugin id and name. It is a pure module: the IPC primitives are injected, and it imports no Electron.
- `src/main/quitHold.ts` holds the quit until the plugins have shut down. It is pure in the same way;
  `src/main/index.ts` connects both to Electron.
- `src/preload/index.ts` exposes one generic bridge, `window.stoa.plugins`. It knows no plugin.
- `src/shared/pluginIpc.ts` holds what both ends of the bridge agree on, and
  `src/shared/builtinPlugin.ts` checks each built-in plugin's manifest and id before activation.
- `src/renderer/src/builtinPlugins.ts` activates the renderer halves, each with a `PluginChannel` bound
  to its id by `src/renderer/src/plugins/pluginChannel.ts`, and collects their section types.
- The workbench gives each section's content an element of its own, attaches the content when the
  section is shown and detaches it when it is not.

### Calls between the halves

The bridge uses three fixed IPC channels: `plugin:invoke`, `plugin:send` and `plugin:event`. Each
carries the plugin id, a name and the arguments. A renderer half never passes the id itself, because
its channel is already bound to it.

`plugin:invoke` always answers with an envelope that holds either the result or the error's message,
and the renderer side unwraps it into a result or a rejection. The handler does not throw, because
Electron rewrites the errors that invoke handlers throw.

```mermaid
sequenceDiagram
  participant RP as RendererPlugin
  participant CH as PluginChannel (bound to id)
  participant PB as Preload bridge
  participant PR as PluginRouter
  participant MP as MainPlugin
  RP->>CH: invoke("create", options)
  CH->>PB: plugins.invoke(id, "create", options)
  PB->>PR: plugin:invoke (id, "create", [options])
  PR->>MP: handler(client, options)
  MP-->>PR: result or rejection
  PR-->>CH: success-or-error envelope
  CH-->>RP: promise settles
  MP->>PR: emit(client, "data", payload)
  PR->>PB: plugin:event (id, "data", [payload]), to that window only
  PB->>RP: listener(payload)
```

### Isolation

Content is attached to an element instead of being returned as React nodes, so a plugin does not
have to share any module instance with the app. The cost is that each React plugin may bring its own copy of React, and
that React context and error boundaries do not cross the boundary.

Renderer halves run in the sandboxed window. Main halves are not sandboxed and have full Node access.

## Package layout

The source of the platform and of each plugin is under the package's own `src/`, split by the process
it runs in. A package has only the directories it needs:

- `src/main/` — the Electron main process.
- `src/renderer/` — the renderer.
- `src/shared/` — code used by both.

The platform also has `src/react/`, the React helper, and `src/testing/`, the loopback for tests.

The app is split the same way, with `src/preload/` as well. Tests and stories sit beside the modules
they cover (see [Testing strategy](testing.md)).

Packages expose their TypeScript source through `exports` in their `package.json`; nothing is
pre-built. The root package lists them under `devDependencies`, never `dependencies`: they are
bundled into the app at build time, while the build leaves `dependencies` out of the bundle to be
loaded at runtime.

## Dependency rules

- The **platform** depends on neither the app nor any plugin.
- A **plugin** depends on the platform and its own files, never on the app or another plugin. It may
  also use the third-party packages it declares. It must not rely on sharing the app's copy of any
  of them, React included.
- The **app** may import the platform anywhere, but plugin packages only from composition files.

A **composition file** is an app file whose job is to bring the plugins into the app. There is one for
each half: `src/renderer/src/builtinPlugins.ts` and `src/main/builtinPlugins.ts`. The exception exists
because built-in plugins are registered statically, and goes away once they are loaded at runtime.

One package imports another by package name, never by a relative path. ESLint
checks the static imports and re-exports in `src/`, `platform/` and `plugins/` against these rules.
Declaring dependencies is not enough, because npm hoists workspace packages, so an undeclared import
resolves too.
