# Section deck

Feature code: **`SD`** (requirement IDs `RSD-*`; see
[conventions](../../conventions.md)).

The **Section deck** is a reusable, presentational component: a row of sections
that scrolls horizontally. Scrolled to the start, the sections lie side by side;
scrolled further, each later section slides over the earlier ones like sheets of
paper, and a covered section is left as a **spine** showing its title and icon
on its colour. A section can be pinned so that it is never covered, and resized
by the user. It is meant as the content of the
[Tab control](../tab-control/_index.md)'s panel; the
[Workbench](../workbench/_index.md) uses it there.

- [Description](description.md) — the layout model, the stack, and the CSS
  contract.
- [Requirements](requirements.md) — behavioral requirements (`RSD-*`) and open
  seeds.
- [Acceptance](acceptance/_index.md) — which test tier owns each requirement (no
  system scenarios).

Honors the global [constraints](../../constraints.md),
[cross-cutting requirements](../../cross-cutting.md) (X-1 keyboard, X-2 mouse,
X-3 theming), and [definitions](../../definitions.md).
