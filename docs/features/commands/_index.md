# Commands

Feature code: **`CM`** (requirement IDs `RCM-*`; see
[conventions](../../conventions.md)).

A **command** is a named action of a running [workspace](../../definitions.md)
that a script can find and run: it has an id, a description, declared parameters
and a scope. Commands are kept in a **registry**, which the
[control endpoint](../control-endpoint/_index.md) lists and runs them from. Most
of them change the [layout](../workbench/description.md#the-layout).

- [Description](description.md) — what a command is, listing and running, the
  table of commands and what is not a command.
- [Requirements](requirements.md) — behavioral requirements (`RCM-*`) and open
  seeds.
- [Acceptance scenarios](acceptance/_index.md) — which tier owns which
  requirement, and the system-tier BDD.

Honors the global [constraints](../../constraints.md),
[cross-cutting requirements](../../cross-cutting.md), and
[definitions](../../definitions.md).
