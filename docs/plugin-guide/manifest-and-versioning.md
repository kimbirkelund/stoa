# The manifest and versioning

## The manifest

Every plugin has a `stoa-plugin.json` in its root. From
[`examples/hello-plugin/stoa-plugin.json`](../../examples/hello-plugin/stoa-plugin.json):

```json
{
  "id": "hello",
  "name": "Hello",
  "version": "1.0.0",
  "apiVersion": "2.0",
  "backend": "src/backend/index.ts",
  "frontend": "src/frontend/index.tsx"
}
```

[The manifest](../features/plugins/description.md#the-manifest) in the feature's
description lists the fields and the form each must have (RPL-1, RPL-2). In
practice:

- **You write the source manifest; the build writes the one the app reads.**
  Yours names source files. `stoa-build-plugin` writes a copy to the output
  directory that names `backend.js`, `frontend.js` and `frontend.css` instead.
- **Leave `stylesheet` out** when the frontend imports its styles, as the
  example does. The build bundles them and adds the field.
- **`version` is your plugin's own** and has nothing to do with `apiVersion`. To
  set it when you build a release, instead of in the file, use
  `npm run build -- --version 1.2.3`.
- **A misspelled optional field goes unnoticed**, because unknown fields are
  ignored (RPL-21).

## Which `apiVersion` to ask for

The plugin API has a version of its own, `major.minor`, which is that of the
`@stoa/plugin-api` package: package 1.2.x provides API 1.2. It is not the
version of the app.

`apiVersion` is the **lowest** API version your plugin needs. The app loads the
plugin when it provides the same major and at least that minor (RPL-52); see
[API version](../features/plugins/description.md#api-version). So ask for no
more than you use: each minor you add shuts out the apps that do not have it
yet.

To find the lowest version, look at what you use of the API. The doc comment of
each exported type, function and constant ends with a line such as `@since 1.0`,
the version it arrived in, and a member added to a type later has its own. See
[`platform/src/frontend/sections.ts`](../../platform/src/frontend/sections.ts)
for an example. The [theme tokens](../../platform/src/theme.css) are part of the
API too: they are all since 1.0, unless the comment on a token says otherwise.

The highest `@since` among them is your `apiVersion`. Your editor shows the
comments when you point at a name, and the [reference](reference.md) links to
them. Nothing checks this for you: a plugin that asks for less than it uses is
loaded, and fails when it reaches what is missing.

When you start to use something newer, install a `@stoa/plugin-api` that has it,
and raise `apiVersion` in the same change. A new major means that the API
changed in a way that can break plugins. A plugin built for the earlier major is
no longer loaded, until you have adapted it and changed its `apiVersion`.

## Changed in 2.0

API 2.0 renames what said main or renderer, and changes nothing else. A 1.x
plugin is refused by the version rule (RPL-52); there is no shim. Rename these:

| What               | 1.x                                                        | 2.0                                                              |
| ------------------ | ---------------------------------------------------------- | ---------------------------------------------------------------- |
| Entries            | `@stoa/plugin-api/main`, `@stoa/plugin-api/renderer`       | `@stoa/plugin-api/backend`, `@stoa/plugin-api/frontend`          |
| Backend types      | `MainPlugin`, `MainHost`, `MainContribution`               | `BackendPlugin`, `BackendHost`, `BackendContribution`            |
| Frontend types     | `RendererPlugin`, `RendererHost`, `RendererContribution`   | `FrontendPlugin`, `FrontendHost`, `FrontendContribution`         |
| Manifest fields    | `main`, `renderer`                                         | `backend`, `frontend`                                            |
| Source directories | `src/main/`, `src/renderer/`                               | `src/backend/`, `src/frontend/`                                  |
| Built files        | `main.js`, `renderer.js`, `renderer.css`, `main-[hash].js` | `backend.js`, `frontend.js`, `frontend.css`, `backend-[hash].js` |
| `apiVersion`       | `"1.0"`                                                    | `"2.0"`                                                          |
| Package range      | `^1.0.0`                                                   | `^2.0.0`                                                         |

The build does not recognise output built for 1.x as an earlier build, and
refuses to replace it. Delete that output directory by hand before you build.

## App releases

| App release                     | API version |
| ------------------------------- | ----------- |
| None yet; built from a checkout | 2.0         |

No release of the app loads plugins yet. The latest, 1.0.10-alpha, is older than
the plugin API. Until there is one, run your plugin in the app from a checkout
of the repository, as in [Getting started](getting-started.md). The API version
that a checkout provides is in its
[`platform/version.json`](../../platform/version.json).

## When the version does not fit

Suppose that the example asked for API 2.1 while only 2.0 is there.

**At build time**, `stoa-build-plugin` checks the manifest against the
`@stoa/plugin-api` that is installed in your project. It fails and writes
nothing (RPL-55); an earlier build in the output directory stays as it was. The
error is followed by a stack trace:

```text
Error: Plugin manifest "apiVersion" 2.1 is not supported; the plugin API here is 2.0.
```

Install a newer `@stoa/plugin-api`, or lower `apiVersion`.

**When the app starts**, it checks the built manifest against its own API
version, which can be older than the one you built with. It skips the plugin,
backend and frontend, and carries on with the others (RPL-53). The log of the
app's backend process, which is the terminal when you start the app from one,
has the plugin's directory and the same message:

```text
Skipped the plugin in /home/ada/my-plugin/dist/hello-plugin. Error: Plugin manifest "apiVersion" 2.1 is not supported; the plugin API here is 2.0.
```

The window shows nothing. All the user sees is that the plugin's section types
are missing. Telling the user is an
[open seed](../features/plugins/requirements.md#open-seeds-not-yet-specified).
[Troubleshooting](troubleshooting.md) lists the other reasons for which a plugin
is skipped.

An `apiVersion` that is not a string of the form `major.minor` is refused in the
same two places (RPL-54). The number `2.0` is a common mistake; it needs quotes:

```text
Plugin manifest "apiVersion" must be a string of the form "major.minor", such as "2.0".
```
