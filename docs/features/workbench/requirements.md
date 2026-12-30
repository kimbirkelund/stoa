# Workbench — Requirements

Behavioral requirements for the workbench (feature code `WB`). See
[conventions](../../conventions.md) for the ID scheme and
[foundations](../../_index.md#foundations) for `C-*`/`X-*`. Terms (outer tab,
inner tab, add section, section type, content) are defined in
[description](description.md).

## Composition

- **RWB-1 (state) — Shown in an open workspace.** While a workspace is open, the
  application shall show the tab control with the selected inner tab's section
  deck in its panel, together filling the window below the workspace name.

## Tabs

- **RWB-2 (event) — Added tab is selected.** When the user adds a tab on either
  row, the workbench shall append it to that row and select it. A new outer tab
  shall hold one inner tab, selected. A new inner tab shall hold no sections and
  have no focused section. If no outer tab is selected, then the workbench shall
  add no inner tab.
- **RWB-3 (event) — Close a tab.** When the user closes a tab, on either row and
  including the last one, the workbench shall remove it. When the closed tab was
  selected, the workbench shall select the next tab in its row, else the
  previous one, else none; otherwise it shall keep the selection.
- **RWB-4 (state) — Hint without an inner tab.** While no inner tab is selected,
  the workbench shall show a one-line hint in the panel instead of a section
  deck.
- **RWB-5 (ubiquitous) — Inner selection per outer tab.** The workbench shall
  remember each outer tab's selected inner tab and restore it when the outer tab
  is selected again.
- **RWB-6 (event) — Reorder tabs.** When the user moves a tab within its row,
  the workbench shall show that row in the new order and keep the selection.

## Sections

- **RWB-7 (ubiquitous) — Sections per inner tab.** The workbench shall keep for
  each inner tab its own sections, with their widths and pinned state, and its
  own focused section.
- **RWB-8 (ubiquitous) — Trailing add section.** The workbench shall show the
  add section as the right-most section of every deck.
- **RWB-9 (event) — Add a section.** When the user activates a section type's
  "Add" button, the workbench shall add a section of that type, at the type's
  default width, before the add section, make it the focused section and reveal
  it.
- **RWB-10 (event) — Remove a section.** When the user activates a section's
  "Remove section" button, the workbench shall remove that section. When the
  removed section was the focused one, the workbench shall make the next section
  of the inner tab focused, else the previous one, else none; otherwise it shall
  keep the focused section.

## Section types and content

- **RWB-13 (ubiquitous) — Every section has a type.** The workbench shall give
  each section exactly one section type, set when the section is added and not
  changed afterwards.
- **RWB-14 (ubiquitous) — One "Add" button per type.** The workbench shall show
  in the add section one button for each available section type, labelled "Add"
  followed by the type's label.
- **RWB-15 (ubiquitous) — Content comes from the type.** The workbench shall
  show in each section the content that the section's type creates for it,
  separate from the content of every other section.
- **RWB-16 (event) — Content is created on first show.** When the inner tab
  holding a section is shown and the section has no content yet, the workbench
  shall have the section's type create it. The workbench shall create no content
  for a section whose inner tab has never been shown.
- **RWB-17 (state) — Content is kept.** While a section exists, the workbench
  shall keep its content, also while another tab is shown, and show that same
  content when the section is shown again.
- **RWB-18 (event) — Content is disposed.** When a section is removed, when the
  inner or outer tab holding it is closed, or when the workbench itself is no
  longer shown, the workbench shall dispose the section's content, and leave the
  content of the sections that remain unaffected.
- **RWB-19 (unwanted) — Unknown section type.** If a section's type is not one
  of the available section types, then the workbench shall show "Unknown section
  type" with the type's id and a "Remove section" button in that section, and
  show the other sections as usual.

## Focus

- **RWB-12 (event) — The shown tab has focus.** When the workbench is first
  shown, or the selected inner tab changes by any means, the workbench shall
  move focus to the focused section's element of the deck it now shows, or to
  the panel when no inner tab is selected, wherever focus was before.

## Boundaries

- **RWB-11 (ubiquitous) — Nothing persisted.** The workbench shall persist none
  of its state, so that opening a workspace shows one outer tab with one inner
  tab holding two placeholder sections.

## Open seeds (not yet specified)

- **Real content** in tabs (see [Projects](../projects/_index.md)).
- **Persisting** tabs, sections, widths and pinned state.
- **Adding and removing sections from the deck itself** (see the
  [Section deck](../section-deck/requirements.md#open-seeds-not-yet-specified)
  seeds).
- **Keeping the scroll position** of a deck across a tab switch.
