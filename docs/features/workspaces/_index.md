# Workspaces

Feature code: **`WS`** (requirement IDs `RWS-*`; see
[conventions](../../conventions.md)).

The **Workspaces** feature owns the application-level lifecycle of a
[workspace](../../definitions.md): resolving which workspace to open at startup
(command-line name or the launcher), persisting workspaces by name in the
app-managed configuration directory, keeping each workspace to one process with
at most one window, closing it, and degrading gracefully when a requested
workspace cannot be opened.

- [Description](description.md) — how workspace lifecycle works (prose, mental
  model).
- [Requirements](requirements.md) — behavioral requirements (`RWS-*`) and open
  seeds.
- [Acceptance scenarios](acceptance/_index.md) — system-tier BDD (RWS-1, RWS-7,
  RWS-9 and RWS-16).

The launcher that RWS-2 presents is elaborated by the
[Workspace launcher](../workspace-launcher/_index.md) feature, and the endpoint
that keeps a workspace to one process by the
[Control endpoint](../control-endpoint/_index.md) feature. Honors the global
[constraints](../../constraints.md) (notably C-3 text storage),
[cross-cutting requirements](../../cross-cutting.md), and
[definitions](../../definitions.md).
