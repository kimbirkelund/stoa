# Hello plugin

An example plugin for Stoa, to copy as the start of your own. It adds a section
type, "hello": enter a name, press Send, and the section shows the answer to the
call and the event that came with it.

- `stoa-plugin.json`: the manifest, which names the backend and the frontend.
- `src/backend/`: the backend, which runs in Node. It answers one call and emits
  one event.
- `src/frontend/`: the frontend, which runs in each window. It makes the section
  with React.

When you copy it, choose an id of your own. The manifest, the backend and the
frontend state the plugin's id, and must agree; the section type has an id too.
Also change the names in `package.json` and `stoa-plugin.json`, and the output
directory in the scripts.

## Install

`@stoa/plugin-api` is not published to the npm registry yet, so a plain
`npm install` fails. Install it from a tarball instead, which also installs
everything else:

```sh
npm install <path to stoa-plugin-api-1.0.0.tgz>
```

To make the tarball, run `npm run pack:plugin-api -- --version 1.0.0` in a
checkout of Stoa with its dependencies installed. It prints the tarball's path.

Installing it replaces the version range of `@stoa/plugin-api` in `package.json`
with the path of the tarball. Put `^1.0.0` back once the package is published.
There is no lockfile until then, as `.npmrc` says; remove that file to get one.

## Scripts

- `npm run typecheck` checks the types.
- `npm test` runs the unit tests. They need no running app: `Loopback` connects
  the backend and the frontend in memory.
- `npm run build` builds the plugin into `dist/hello-plugin/`.
- `npm run watch` does the same, and builds again after each change.

## Run and debug

Stoa loads the plugin when started with `--plugin-dir <path to dist>`. The
option takes the directory that holds the built plugin, not the plugin itself.

During development, run Stoa from a checkout of its repository. The script
`build.ps1` below is in that checkout, not in this project, and needs
PowerShell.

1. Here, start the watch build and leave it running:

   ```sh
   npm run watch
   ```

   Wait until it reports the first build. There is no `dist/` before that, and
   step 2 needs it.

2. In the checkout of Stoa, start the app with the plugin:

   ```pwsh
   ./build.ps1 -DoRun -PluginDir <path to this project>/dist
   ```

   Open a workspace, and press "Add hello".

3. After a change to the backend or the frontend, wait until the watch build
   reports it, then quit the app and start it again. Reloading the window is not
   enough: it renews the frontend only, and leaves the backend as it was.

To debug the plugin's backend, add `-Inspect` to the command in step 2. It opens
the inspector of the app's backend process on port 5858. Attach a Node debugger
to `localhost:5858`: in Chrome, open `chrome://inspect` and add that address
under "Configure"; in VS Code, use an `attach` configuration of type `node` with
that port. The source maps show `src/backend/`, where you can set breakpoints.
The app does not wait for the debugger, so by the time you attach, `activate`
has run. Breakpoints work in what runs later, such as the handler of `greet`.

To debug the plugin's frontend, open the DevTools of the app's window, with
"Toggle Developer Tools" in the View menu. `src/frontend/` is under Sources.
