# Plugin guide

How to build a plugin for Stoa outside its repository, without reading the app's
source. The guide shows how to do things. The rules themselves are in the
[Plugins feature](../features/plugins/description.md), whose requirement ids
(`RPL-*`) the pages cite.

Two plugins serve as examples, and every code sample names the file it comes from:

- [`examples/hello-plugin/`](../../examples/hello-plugin/) is a small, complete
  plugin project, to copy as the start of your own.
- [`plugins/terminal/`](../../plugins/terminal/) is the app's own terminal, for
  what the small one does not need.

## Start

- [Getting started](getting-started.md) — from an empty directory to a plugin that
  runs in the app.
- [The manifest and versioning](manifest-and-versioning.md) — `stoa-plugin.json`,
  which API version to ask for, and what happens when the app does not have it.

## Look up

- [Reference](reference.md) — where every exported type, function and theme token
  is described.
