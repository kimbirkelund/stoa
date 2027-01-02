# Command-line client

Feature code: **`CL`** (requirement IDs `RCL-*`; see
[conventions](../../conventions.md)).

The **command-line client** lets a script or an agent use Stoa: it lists,
creates, opens and closes [workspaces](../../definitions.md), lists the
[commands](../commands/_index.md) of an open workspace and runs one. It prints
the result and exits. It reaches an open workspace through the
[control endpoint](../control-endpoint/_index.md). An installed Stoa starts it
with the [`stoa` command](description.md#the-installed-command).

- [Description](description.md) — the installed command, the grammar, the
  output, the codes and how the client works (prose, examples).
- [Requirements](requirements.md) — behavioral requirements (`RCL-*`).
- [Acceptance scenarios](acceptance/_index.md) — which tier owns which
  requirement, and the system-tier BDD.

Honors the global [constraints](../../constraints.md) (notably C-1 portability),
[cross-cutting requirements](../../cross-cutting.md), and
[definitions](../../definitions.md).
