# Native dependencies and packaging

You distribute a plugin **built**: the directory that `stoa-build-plugin`
writes, such as `dist/hello-plugin`. The app loads it as it is, and neither
compiles anything nor installs packages (RPL-35).

**In your project**, `npm run build` makes it. The version of a release can be
given on the command line, as in `npm run build -- --version 1.2.3`.

## What is in a built plugin

| File               | What it is                                                                     |
| ------------------ | ------------------------------------------------------------------------------ |
| `stoa-plugin.json` | The manifest, which names the files below                                      |
| `package.json`     | Only `"type": "module"`, so that Node reads `backend.js` as an ES module       |
| `backend.js`       | The backend with the packages it imports                                       |
| `frontend.js`      | The frontend with the packages it imports, React included                      |
| `frontend.css`     | The styles that the frontend imports, if any                                   |
| Other `.js` files  | Code that the backend or frontend imports dynamically, with `import()`, if any |
| `*.js.map`         | A source map for each of the `.js` files. They contain your source code        |
| `node_modules/`    | The native packages you list, if any                                           |

Always ship the whole directory: which files it holds depends on your code, and
their names can change with each build.

Only `electron`, Node's own modules and the native packages are left out of the
backend's bundle.

**A file that your backend reads at runtime is not copied.** Do one of these:

- Import the data, as in `import data from './data.json'`. It is then part of
  `backend.js`.
- Copy the file into the output directory in the `build` script of your
  `package.json`, after `stoa-build-plugin`, and read it from
  `new URL('./<file>', import.meta.url)`. The watch build does not do this, and
  each of its builds replaces the directory, so the file is missing there until
  you copy it again.

The build replaces the output directory. It refuses one that holds anything
other than an earlier build.

## Native packages

A package with a native module (a `.node` file) cannot be bundled. List it under
`stoa.nativeDependencies` in your `package.json`, beside the ordinary
dependency. The build then leaves it out of `backend.js` and copies the whole
package into `node_modules/` of the built plugin. Only the backend can use one.

The terminal does this for `node-pty`. From
[`plugins/terminal/package.json`](../../plugins/terminal/package.json):

```json
  "stoa": {
    "nativeDependencies": [
      "node-pty"
    ]
  }
```

The backend imports it as usual, as in
[`plugins/terminal/src/backend/pty.ts`](../../plugins/terminal/src/backend/pty.ts):

```ts
import { spawn } from 'node-pty'
```

What to look out for:

- **Packages that it needs at runtime are not copied with it.** List those too.
- **It must be installed.** Otherwise the build fails with
  `The native dependency "node-pty" of <my-plugin> is not installed.`
- **It must fit Electron.** The app runs your backend in Electron, not in the
  Node.js on your machine. Packages that use Node-API work in both. Others must
  be built for the version of Electron that the app uses, which is in the
  [`package.json`](../../package.json) of Stoa.
- **It must fit the user's machine.** The build copies what is installed on
  yours. A package may hold binaries for several systems, or only the one
  compiled when you installed it. In the second case, build your plugin on each
  system you support.
- **npm may not have run its install script.** Some versions ask you to approve
  these scripts first; look for a warning when you install.

`node-pty` 1.1.0 is an example of the last two. It has binaries for macOS and
Windows and compiles one on Linux. On macOS, its `spawn-helper` also lacks the
permission to be executed. Stoa sets that after each install, with
[`scripts/fix-node-pty.mjs`](../../scripts/fix-node-pty.mjs); a plugin of yours
that uses `node-pty` has to do the same before it is built.

The unit tests do not load the built plugin, so try it in the app on each
system; see [The development loop](development.md#the-loop).

## Hand it over

There is no plugin registry, and no format for a package. Send the built
directory, for example as a zip file, with a note on the systems it is for. What
the user does with it is in [Installing a plugin](installing.md).
