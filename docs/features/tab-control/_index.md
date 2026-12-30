# Tab control

Feature code: **`TC`** (requirement IDs `RTC-*`; see
[conventions](../../conventions.md)).

The **Tab control** is a reusable, presentational component with two levels of
tabs (an outer row whose tabs each own an inner row) and one panel. It selects,
closes and adds tabs at both levels by mouse and keyboard, binds every keyboard
command through a configurable keymap, and takes its layout and theme from a
consumer stylesheet alone. The [Workbench](../workbench/_index.md) uses it; the
Projects feature ([RPJ-1](../projects/requirements.md)) will use it for project
tabs.

- [Description](description.md) — the two levels, the keymap model, and the CSS
  contract.
- [Requirements](requirements.md) — behavioral requirements (`RTC-*`) and open
  seeds.
- [Acceptance](acceptance/_index.md) — which test tier owns each requirement (no
  system scenarios).

Honors the global [constraints](../../constraints.md),
[cross-cutting requirements](../../cross-cutting.md) (X-1 keyboard, X-2 mouse,
X-3 theming), and [definitions](../../definitions.md).
