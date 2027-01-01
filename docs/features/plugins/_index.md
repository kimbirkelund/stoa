# Plugins

Feature code: **`PL`** (requirement IDs `RPL-*`; see
[conventions](../../conventions.md)).

The **Plugins** feature is the contract between the app and a plugin: what a
plugin consists of, what it contributes, how its content reaches the screen, and
how its backend and frontend talk to each other. The contract is the same for
built-in and third-party plugins, so it never assumes that a plugin was compiled
with the app.

- [Description](description.md) — the manifest, backend and frontend, content,
  the channel and shutdown.
- [Requirements](requirements.md) — behavioral requirements (`RPL-*`) and open
  seeds.
- [Acceptance](acceptance/_index.md) — which test tier owns each requirement.

To write a plugin, see the [Plugin guide](../../plugin-guide/_index.md), and its
page on [testing a plugin](../../plugin-guide/testing.md).

See [Architecture](../../architecture.md#the-plugin-contract) for the parts that
define and serve the contract. Honors the global
[constraints](../../constraints.md),
[cross-cutting requirements](../../cross-cutting.md) and
[definitions](../../definitions.md).
