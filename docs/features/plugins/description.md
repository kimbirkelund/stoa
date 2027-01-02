# Plugins — Description

A **plugin** is a manifest with an optional backend and an optional frontend,
one for each process it runs in. The **host** is the part of the app that
activates plugins and serves the contract to them. The contract itself is the
platform package, `@stoa/plugin-api`.

## The manifest

The manifest is the file `stoa-plugin.json` at the plugin's root. It describes
the plugin to the host. It is separate from `package.json` because it travels
with the built plugin, whose `package.json` is written by the build only to say
that the modules are ES modules (`"type": "module"`).

| Field        | Required          | Meaning                                                                                                                   |
| ------------ | ----------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `id`         | Yes               | Identifies the plugin: a lowercase letter, then lowercase letters, digits or hyphens. Unique among the plugins of a host. |
| `name`       | Yes               | The plugin's name as shown to the user; not empty.                                                                        |
| `version`    | Yes               | The plugin's own version: a semantic version such as `1.2.3`.                                                             |
| `apiVersion` | Yes               | The lowest API version the plugin needs: a string `major.minor`, such as `"1.2"`.                                         |
| `backend`    | One of these two, | Path of the backend's entry module.                                                                                       |
| `frontend`   | or both           | Path of the frontend's entry module.                                                                                      |
| `stylesheet` | No                | Path of the stylesheet the host applies for the frontend.                                                                 |

Entry paths and the stylesheet path are relative to the plugin's root and use
forward slashes. They have no `..` segments and name a file: the last segment is
neither empty nor `.`. Fields that are not in the table are ignored.

### API version

The contract has a version of its own, apart from the app's: the major and minor
of the version of `@stoa/plugin-api`. Adding to the contract raises the minor
and breaking it raises the major, and each exported member says in its doc
comment, with `@since`, which version it arrived in. Until `@stoa/plugin-api`
has first been released, a contract change does not change the version.

`apiVersion` means "at least". A host serves a plugin when the majors are equal
and the plugin's minor is not above the host's: a host at `1.2` serves `"1.0"`
and `"1.2"`, but neither `"1.3"` nor `"2.0"`. A plugin it cannot serve is
rejected with a message that names both versions. A number, such as `1`, is not
a version and makes the manifest invalid.

## Backend and frontend

The backend and the frontend are each the default export of an entry module.
Each has the plugin's id and an `activate` function, which is given a host
object and returns what it contributes. Activation is synchronous: `activate`
returns the contribution itself, not a promise of it.

- The **frontend** (`FrontendPlugin`) runs in the app's frontend process, which
  is sandboxed. Its host object holds the plugin's channel, and it contributes
  section types.
- The **backend** (`BackendPlugin`) runs in the app's backend process and is not
  sandboxed: it has full Node access. Its host object registers handlers, emits
  events, reports windows that go away and builds the environment of a
  [process for a node](#processes-for-a-node). It can contribute a `shutdown`
  function.

A plugin that needs nothing from the app's backend process has only a frontend.

## Where plugins come from

Every plugin is loaded at runtime from a **plugins directory**, each of whose
child directories with a `stoa-plugin.json` is one plugin. There are three
kinds:

- the one shipped with the app, which holds the **built-in** plugins;
- `plugins` in the app's user data directory;
- each directory named by a `--plugin-dir <path>` or `--plugin-dir=<path>`
  argument, which can be repeated.

Where two plugins have the same id, one is loaded: a built-in one before any
other, then one of the user data directory, then one of the `--plugin-dir`
directories in the order of the arguments.

A plugin is built with `stoa-build-plugin`, the command that `@stoa/plugin-api`
ships. It refuses a manifest that asks for an API version the package it is
built against does not serve.

With `--watch` the command builds once, then again after each change in the
plugin directory, ignoring `node_modules`, `.git`, the output directory and the
staging directory `.stoa-build/` that each rebuild goes to first. A rebuild that
fails is reported and leaves the last good output in place. The command keeps
running until it is interrupted. The app does not pick up a rebuilt plugin until
it is restarted: a window reload renews frontends only, so it is not a way to
reload a plugin.

A watch has two limits. It does not notice changes behind a symlinked directory
inside the plugin directory. And two watches must not run at the same time when
their output directories have the same name and the same grandparent, such as
`plugins/a/dist` and `plugins/b/dist`, because they would share one staging
directory. An output of `dist/<plugin id>` inside each plugin avoids that.

A plugin is distributed built: the manifest, the entry modules it names
(`backend.js` and `frontend.js`), the stylesheet it names if it has one
(`frontend.css`), source maps and any files the backend needs at runtime. The
backend's bundle carries its own dependencies; only `electron`, the Node
built-ins and native packages, which are copied beside it, stay outside.

A plugin that cannot be loaded is logged and skipped; the app and the other
plugins carry on. A change to a plugin takes effect when the app is restarted.

A backend runs unsandboxed, so installing a plugin that has one trusts it with
everything the user can do. A plugin with only a frontend needs the same trust:
it shares the page with the app, and can from there call the backend of any
other plugin, such as the terminal's, which runs commands.

## Content

A section type creates the content of its sections. Its id is unique across
plugins, and `tabs` and `sections` are reserved: they name the containers of the
[layout](../workbench/description.md#the-layout). `create` receives the
section's id and a context whose `remove()` removes the section. The content has
three functions:

- `attach(container)` — show the content in this element.
- `detach()` — the content is no longer shown there.
- `dispose()` — free everything the content holds. Attached content is detached
  first, and nothing is called on the content afterwards.

Attaching and detaching can repeat: that is how content survives a tab switch.
The host gives content a plain element to fill, so a plugin can use any
framework, or any version of React. It also means that no React context crosses
the boundary, and that an error in a plugin's UI does not reach the app's error
boundaries.

If `create` throws or returns nothing, the section shows a message and a "Remove
section" button in place of the content. The host does not try again.

The rules that the workbench and the section deck follow towards content also
apply to a plugin's content:

- [Workbench](../workbench/requirements.md#section-types-and-content) RWB-13 to
  RWB-19: the type of a section, its "Add" button, and when its content is
  created, kept and disposed.
- [Section deck](../section-deck/requirements.md) RSD-30 and RSD-31: moving
  focus into and out of content by keyboard. Entering relies on the tab order of
  the content's elements. The key that leaves never reaches the content; it
  receives every other key.

Theme tokens are CSS custom properties, which content inherits from the element
it is attached to. A plugin may use the platform's tokens, and defines defaults
under `:root` for its own. A theme assigns values to these tokens; the contract
promises no attribute or class that says which theme is in effect. See
[X-3](../../cross-cutting.md).

### React content

`@stoa/plugin-api/react` is an optional helper that turns a render function into
content with a React root of its own. Because errors do not reach the app, the
helper catches them itself and shows a fallback. No other part of the platform
imports React.

## The channel

A plugin's frontend talks to its own backend over a **channel**. The host binds
the channel to the plugin's id, so a call over it reaches no other plugin. That
is not isolation: the app's own bridge in the page, `window.stoa.plugins`, takes
the id of any plugin. There are three kinds of call, each with a name and
arguments:

| Kind    | Direction           | Frontend | Backend  | Answer                  |
| ------- | ------------------- | -------- | -------- | ----------------------- |
| Request | Frontend to backend | `invoke` | `handle` | A promise of the result |
| Message | Frontend to backend | `send`   | `on`     | None                    |
| Event   | Backend to frontend | `on`     | `emit`   | None                    |

Arguments and results are copied between the processes by the structured clone
algorithm. A value that cannot be cloned, such as a function, makes the call
fail. An instance of a class arrives as a plain object: its prototype is lost,
without an error.

A request that fails rejects with an `Error` that carries only the message of
the plugin's own error. Its class, stack and other properties do not cross. A
message has no answer, so an error in its listener is logged by the host and the
sender does not learn of it.

The backend registers at most one handler per name for requests, and one per
name for messages. The frontend can add several listeners to one event. Messages
from one window, and events to one window, arrive in the order they were sent.

The backend knows each window by a **client id**, an opaque value. Every handler
receives the id of the calling window, and an event is emitted to one client id.

## Processes for a node

A backend may start a process for a node of the
[layout](../workbench/description.md#the-layout), such as the shell of a
terminal section. The host's `processEnvironment(nodeId)` returns the
environment for such a process, so that the process can learn where it belongs
and can run `stoa`. Using it is how a plugin opts in: the host changes nothing
about processes that a backend starts with another environment.

The environment is a copy of the backend's own, with:

| Variable         | Value                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------- |
| `STOA_WORKSPACE` | The stored name of the held workspace. Left out when the process holds none.                            |
| `STOA_NODE`      | The node id that the plugin passed, which is the id that `create` received. The host does not check it. |
| `PATH`           | The directory of the app's launcher comes first, so the process finds `stoa`.                           |

That directory is `<resources>/bin` in a packaged app and `packaging/bin` of the
checkout in development. On Windows the existing variable is found ignoring
casing.

The two `STOA_*` variables hold for as long as the process runs: within one run
a node keeps its id (RWB-23), and a process holds one workspace.

The backend deletes both from its own environment when it starts. A Stoa started
from a terminal of another Stoa therefore does not pass the outer one's values
on, also through a plugin that does not use the helper.

## Windows and quitting

A backend can hold things on behalf of a window, such as processes. The host
tells it when a window has gone away, so that it can free them. When the app
quits, the host calls every backend's `shutdown` and waits for it. By then every
window is gone and the backend has been told so. If a shutdown fails, a normal
quit could hang on what is left, so the host ends the process by force.

Reloading a window's page activates the frontend again in the same window. The
window keeps its client id and the backend is not told that it went away,
because it did not. A backend must therefore tolerate a frontend that starts
over under a client id it already knows.

## Testing a plugin

`@stoa/plugin-api/testing` connects a backend to channels in memory, so that a
plugin can be tested at the unit and component tiers without Electron.
