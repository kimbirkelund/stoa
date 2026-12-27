# Architecture

How the source is divided, and which part may depend on which. Terms are defined in
[Definitions](definitions.md).

## The three parts

| Part                 | Lives in        | Package            | Holds                                                                       |
| -------------------- | --------------- | ------------------ | --------------------------------------------------------------------------- |
| **Platform**         | `platform/`     | `@stoa/plugin-api` | What plugins are built against: the section contract types and theme tokens |
| **Built-in plugins** | `plugins/<id>/` | `stoa-plugin-<id>` | The plugins shipped with the app, one package each                          |
| **App**              | `src/`          | the root package   | The Electron app, which builds the UI around the platform and the plugins   |

The parts are npm workspace packages, with the app as the root package. The platform holds only the
types of the section contract; the code that keeps track of section contents belongs to the app.

The terminal section type is still part of the app.

## Built-in and third-party plugins

The aim is that third parties build plugins the same way the built-in ones are built. A built-in
plugin is therefore an ordinary package: it declares its own dependencies and depends on the platform
by package name. Loading plugins at runtime is not supported yet; the app registers the built-in ones
statically.

## Package layout

The source of the platform and of each plugin is under the package's own `src/`, split by the process
it runs in. A package has only the directories it needs:

- `src/main/` — the Electron main process.
- `src/renderer/` — the renderer.
- `src/shared/` — code used by both.

The app is split the same way, with `src/preload/` as well. Tests and stories sit beside the modules
they cover (see [Testing strategy](testing.md)).

Packages expose their TypeScript source through `exports` in their `package.json`; nothing is
pre-built. The root package lists them under `devDependencies`, never `dependencies`: they are
bundled into the app at build time, while the build leaves `dependencies` out of the bundle to be
loaded at runtime.

## Dependency rules

- The **platform** depends on neither the app nor any plugin.
- A **plugin** depends on the platform and its own files, never on the app or another plugin. It may
  also use the third-party packages it declares. React is a peer dependency, so that a plugin uses
  the app's copy.
- The **app** may import the platform anywhere, but plugin packages only from composition files.

A **composition file** is an app file whose job is to bring the plugins into the app. The only one is
`src/renderer/src/builtinPlugins.ts`. The exception exists because built-in plugins are registered
statically, and goes away once they are loaded at runtime.

One package imports another by package name, never by a relative path. ESLint
checks the static imports and re-exports in `src/`, `platform/` and `plugins/` against these rules.
Declaring dependencies is not enough, because npm hoists workspace packages, so an undeclared import
resolves too.
