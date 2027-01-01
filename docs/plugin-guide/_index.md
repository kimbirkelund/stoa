# Plugin guide

How to build a plugin for Stoa outside its repository, without reading the app's
source. The guide shows how to do things. The rules themselves are in the
[Plugins feature](../features/plugins/description.md) and the features around
it. The pages cite them by requirement id: `RPL-*` are in the
[requirements of Plugins](../features/plugins/requirements.md), `RWB-*` in those
of the [Workbench](../features/workbench/requirements.md), `RSD-*` of the
[Section deck](../features/section-deck/requirements.md), `RTC-*` of the
[Tab control](../features/tab-control/requirements.md) and `RTM-*` of the
[Terminal](../features/terminal/requirements.md). `X-*` are
[cross-cutting](../cross-cutting.md).

Two plugins serve as examples, and every code sample names the file it comes
from:

- [`examples/hello-plugin/`](../../examples/hello-plugin/) is a small, complete
  plugin project, to copy as the start of your own.
- [`plugins/terminal/`](../../plugins/terminal/) is the app's own terminal, for
  what the small one does not need.

## Start

- [Getting started](getting-started.md) — from an empty directory to a plugin
  that runs in the app.
- [The manifest and versioning](manifest-and-versioning.md) —
  `stoa-plugin.json`, which API version to ask for, what happens when the app
  does not have it, and what changed in 2.0.

## Writing a plugin

- [Section content](section-content.md) — what a section shows: how it is
  created, shown, hidden and disposed, and what happens when it fails.
- [Host rules for content](host-rules.md) — what content must do, and leave
  alone, so that the keyboard, the tabs and the theme keep working.
- [The backend and the channel](backend-and-channel.md) — code with Node access,
  calls and events between backend and frontend, closed windows, reloads and
  quitting.
- [Theming and styles](theming.md) — the theme tokens, tokens of your own, and
  colours in script.

## Working on a plugin

- [Testing a plugin](testing.md) — backend and frontend in memory, without the
  app.
- [The development loop and debugging](development.md) — the watch build,
  running the app with your plugin, and attaching a debugger.
- [Troubleshooting](troubleshooting.md) — where the app says why it refused a
  plugin, what the messages mean, and the known limits.
- [Native dependencies and packaging](packaging.md) — what a built plugin
  consists of, and packages that cannot be bundled.
- [Installing a plugin](installing.md) — where a built plugin goes, and what a
  user trusts by installing it.

## Look up

- [Reference](reference.md) — where every exported type, function and theme
  token is described.
