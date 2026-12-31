# Workbench

Feature code: **`WB`** (requirement IDs `RWB-*`; see
[conventions](../../conventions.md)).

The **Workbench** is what an open workspace shows: the
[Tab control](../tab-control/_index.md) filling the window, with a
[Section deck](../section-deck/_index.md) in its panel. Tabs and sections can be
added and removed, and each section has a type that provides its content: a
[terminal](../terminal/_index.md) or a placeholder. The tabs are placeholders
and do not satisfy the [Projects](../projects/_index.md) requirements.

- [Description](description.md) — the layout tree, its nodes and operations, who
  owns it, and the section types.
- [Requirements](requirements.md) — behavioral requirements (`RWB-*`) and open
  seeds.
- [Acceptance](acceptance/_index.md) — which test tier owns each requirement.

Honors the global [constraints](../../constraints.md),
[cross-cutting requirements](../../cross-cutting.md) (X-1 keyboard, X-2 mouse,
X-3 theming), and [definitions](../../definitions.md).
