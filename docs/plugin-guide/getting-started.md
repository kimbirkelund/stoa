# Getting started

This page goes from an empty directory to a plugin that runs in the app. The
plugin is [`examples/hello-plugin/`](../../examples/hello-plugin/): it adds a
section in which you enter a name and get a greeting back.

## What you need

- Node.js 24, the version Stoa's own CI uses, or newer, with npm. Older versions
  can fail: the checkout's scripts load TypeScript files directly in Node.js.
- A checkout of the Stoa repository, and PowerShell 7 to run its `build.ps1`.
  The checkout is needed for two things: `@stoa/plugin-api` is not on the npm
  registry yet, and no released app loads plugins yet (see
  [App releases](manifest-and-versioning.md#app-releases)).

Below, `<stoa>` is the path of the checkout and `<my-plugin>` that of your
plugin project. Keep the project outside the checkout.

## 1. Pack the plugin API

`@stoa/plugin-api` holds the types a plugin is written against, a few helpers
and the build command. In `<stoa>`, install the dependencies and pack it:

```pwsh
./build.ps1 -DoInstall
npm run pack:plugin-api -- --version 1.0.0
```

The last line of the output is the path of the tarball,
`<stoa>/out/plugin-api/stoa-plugin-api-1.0.0.tgz`.

Without `--version` the package would be called 0.0.0-dev. The major and minor
you give should be those in
[`platform/version.json`](../../platform/version.json).

## 2. Set up the project

Create the directory `<my-plugin>`, and copy these files into it from
`<stoa>/examples/hello-plugin/`:

| File                    | What it is for                                                          |
| ----------------------- | ----------------------------------------------------------------------- |
| `package.json`          | The dependencies and the scripts                                        |
| `tsconfig.json`         | The settings for the type check                                         |
| `.npmrc`                | Turns the lockfile off while the plugin API is installed from a tarball |
| `.gitignore`            | Leaves out the dependencies and what the build writes                   |
| `src/frontend/css.d.ts` | Lets TypeScript accept the import of a stylesheet                       |

Then install the dependencies, with the tarball from step 1:

```sh
npm install <stoa>/out/plugin-api/stoa-plugin-api-1.0.0.tgz
```

A plain `npm install` fails at this point, because it looks for
`@stoa/plugin-api` on the registry. The command above replaces its version range
in `package.json` with the path of the tarball.

## 3. Write the manifest

The manifest, `stoa-plugin.json` in the root of the project, tells the app what
the plugin is. From
[`examples/hello-plugin/stoa-plugin.json`](../../examples/hello-plugin/stoa-plugin.json):

```json
{
  "id": "hello",
  "name": "Hello",
  "version": "1.0.0",
  "apiVersion": "1.0",
  "backend": "src/backend/index.ts",
  "frontend": "src/frontend/index.tsx"
}
```

`backend` and `frontend` name the entry modules of the plugin's two parts, which
the next two steps write. A plugin can also have only one of them.
[The manifest and versioning](manifest-and-versioning.md) explains the fields.

## 4. Write the backend

The plugin's backend runs in the app's backend process, with full Node access.
This one answers the call `greet`, and emits the event `greeted` to the window
that called. Save it as `src/backend/index.ts`, the path that the manifest names
as `backend`. From
[`examples/hello-plugin/src/backend/index.ts`](../../examples/hello-plugin/src/backend/index.ts):

```ts
import type { BackendPlugin } from '@stoa/plugin-api/backend'

/** Answers the call `greet` with a greeting, and emits the event `greeted` to the calling window. */
const plugin: BackendPlugin = {
  id: 'hello',
  activate: (host) => {
    host.handle('greet', (client, name) => {
      // Arguments come from another process, so check them before use.
      if (typeof name !== 'string' || name === '') throw new Error('A name is required.')
      host.emit(client, 'greeted', `Greeted ${name}`)
      return `Hello, ${name}!`
    })
    return {}
  }
}

export default plugin
```

The plugin is the module's default export, its `id` is the one in the manifest
(RPL-23), and `activate` returns an object even when there is nothing to put in
it (RPL-28). [The backend and the channel](backend-and-channel.md) has more on
calls, events and closed windows.

## 5. Write the frontend

The frontend runs in each window and contributes section types. Copy `index.tsx`
and `hello.css` from `<stoa>/examples/hello-plugin/src/frontend/` to
`src/frontend/`. The first part of `index.tsx` is `HelloSection`, an ordinary
React component. The part that makes it a plugin is at the end of
[`examples/hello-plugin/src/frontend/index.tsx`](../../examples/hello-plugin/src/frontend/index.tsx):

```tsx
const plugin: FrontendPlugin = {
  id: 'hello',
  activate: ({ channel }) => ({
    sectionTypes: [
      {
        id: 'hello',
        label: 'hello',
        defaultWidth: 320,
        create: (_sectionId, { remove }) =>
          reactContent(() => <HelloSection channel={channel} onRemove={remove} />)
      }
    ]
  })
}

export default plugin
```

`channel` connects the component to the backend: it calls `greet` with
`channel.invoke` and listens for `greeted` with `channel.on`. The section type
has an id of its own, which no other plugin may use (RPL-50) and which is not
one of the reserved ids `tabs` and `sections` (RPL-57).
[Section content](section-content.md) explains the section type and what
`create` returns.

## 6. Build

```sh
npm run typecheck
npm run build
```

The build does not check types, which is why there are two commands. It runs
`stoa-build-plugin . dist/hello-plugin`, which writes the plugin in the form the
app loads:

```text
dist/
  hello-plugin/
    stoa-plugin.json
    package.json
    backend.js
    backend.js.map
    frontend.js
    frontend.js.map
    frontend.css
```

The manifest in there names the built files, and has a `stylesheet` because the
frontend imports one.

## 7. Load it

In `<stoa>`, start the app with the plugin:

```pwsh
./build.ps1 -DoRun -PluginDir <my-plugin>/dist
```

Name `dist`, not `dist/hello-plugin`. The option takes a **plugins directory**:
the parent, each of whose child directories can be a plugin (RPL-32, RPL-33).

Create or open a workspace and press "Add hello". Enter a name and press "Send":
the section shows the answer to the call, and the event that came with it.

`-PluginDir` passes each directory on to the app as `--plugin-dir=<path>`. The
script refuses a directory that does not exist or that is itself a plugin. The
app is less strict when it is given `--plugin-dir` directly: it logs a directory
that does not exist (RPL-46), but says nothing about one in which it finds no
plugin, such as the plugin's own directory.

If there is no "Add hello" button, the plugin was not found or was rejected. The
app shows nothing about that in its window. Look in the terminal in which you
started the app, and in the console of the window's DevTools ("Toggle Developer
Tools" in the View menu). [Troubleshooting](troubleshooting.md) explains the
messages.

## Make it your own

- Choose an id. The manifest, the backend and the frontend must state the same
  one. Give the section type an id that is unlikely to be used by another
  plugin, such as one that begins with the plugin's id.
- Change the names in `package.json` and `stoa-plugin.json`, and the output
  directory `dist/hello-plugin` in the scripts.
- The example's tests are the files `*.test.ts` and `*.test.tsx` beside the
  source. They were left out above; `npm test` runs them once they are copied
  too. See [Testing a plugin](testing.md).

To write content of your own, read [Section content](section-content.md), the
[Host rules for content](host-rules.md) and [Theming and styles](theming.md).
For what needs Node, read [The backend and the channel](backend-and-channel.md),
and first add
[the types for Node](backend-and-channel.md#use-node-in-typescript), which the
example leaves out.

After a change to the backend or the frontend, build again and restart the app.
It reads the manifest and the backend only when it starts; reloading the window
renews the frontend only. [The development loop and debugging](development.md)
describes a watch build and how to attach a debugger.

When the plugin is ready for others, see
[Native dependencies and packaging](packaging.md) and
[Installing a plugin](installing.md).
