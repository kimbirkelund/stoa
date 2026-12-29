# Hello plugin

An example plugin for Stoa, to copy as the start of your own. It adds a section
type, "hello": enter a name, press Send, and the section shows the answer to the
call and the event that came with it.

- `stoa-plugin.json`: the manifest, which names the two halves.
- `src/main/`: the main half, which runs in Node. It answers one call and emits
  one event.
- `src/renderer/`: the renderer half, which runs in each window. It makes the
  section with React.

When you copy it, choose an id of your own. The manifest and both halves state
the plugin's id, and must agree; the section type has an id too. Also change the
names in `package.json` and `stoa-plugin.json`, and the output directory in the
scripts.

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
  the two halves in memory.
- `npm run build` builds the plugin into `dist/hello-plugin/`.
- `npm run watch` does the same, and builds again after each change.

To load the plugin, start Stoa with `--plugin-dir <path to dist>`. The option
takes the directory that holds the built plugin, not the plugin itself.
