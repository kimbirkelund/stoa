# Workbench — Requirements

Behavioral requirements for the workbench (feature code `WB`). See
[conventions](../../conventions.md) for the ID scheme and
[foundations](../../_index.md#foundations) for `C-*`/`X-*`. Terms (layout, node,
layout type, operation, first and second row, shown `sections` node, add
section, section type, content) are defined in [description](description.md).

## Layout

- **RWB-20 (ubiquitous) — The layout is a tree of nodes.** The application shall
  hold what a workspace shows as a tree of nodes, each with a `type` and an
  `id`: `tabs` and `sections` nodes, which hold other nodes, and sections, whose
  `type` is the id of their section type and which hold nothing else.
- **RWB-21 (ubiquitous) — A container describes its children.** A `tabs` node
  shall keep the title of each child and which child is selected. A `sections`
  node shall keep the title, width and pinned state of each child and which
  child is focused.
- **RWB-22 (ubiquitous) — Owned by the backend.** The backend shall hold the one
  layout of its workspace, for as long as the process runs, and the window of
  the process shall show that layout.
- **RWB-23 (ubiquitous) — Ids.** The backend shall give every node an id that is
  unique in the layout and that the node keeps for as long as it exists,
  wherever it moves, and shall not give out an id that any node has or had,
  whether that id was given out or given (RWB-24). The initial layout shall have
  the same ids on every start. No other id is kept across restarts.
- **RWB-24 (optional) — Given id.** Where an operation that adds a node gives an
  id for it, the backend shall use that id for the node.
- **RWB-25 (event) — Operation on a node.** When an operation is requested, the
  application shall apply it to the node with the id that the operation names,
  whether or not that node is selected or shown.
- **RWB-26 (unwanted) — Refused operation.** If an operation names a node that
  does not exist, an operation that the node's layout type does not define, a
  child that is not a child of the node, or arguments that do not match the
  operation's parameters, or gives an id that does not match
  `^[a-zA-Z][a-zA-Z0-9_-]*$` or that any node has or had, also when that node is
  gone, then the application shall refuse it and leave the layout unchanged.
- **RWB-32 (event) — Relative operations.** When `selectPrevious` or
  `selectNext` is applied to a `tabs` node, or `focusPrevious` or `focusNext` to
  a `sections` node, the application shall select or focus the child before or
  after the selected or focused one. When there is no such child, or none is
  selected or focused, it shall leave the layout unchanged, without refusing the
  operation. `focusNext` shall never reach the add section.
- **RWB-33 (event) — Id of an added node.** When an operation has added a node
  to the node it names, the backend shall give the id of the added node to
  whoever requested the operation in the backend, whether that id was given out
  or given (RWB-24).
- **RWB-27 (event) — Own operations show at once.** When the user performs an
  operation that needs no new id, the window shall show its result without
  waiting for the backend, and shall not go back to an earlier state when the
  backend reports one from before it handled the operation.
- **RWB-28 (event) — Changes from elsewhere.** When the layout changes by an
  operation that did not come from a window, that window shall show the changed
  layout.
- **RWB-29 (event) — The layout survives a reload.** When a window is reloaded,
  the workbench shall show the layout as it was before the reload: the same
  tabs, titles, order and selection, and the same sections with their widths,
  pinned state and focused section.
- **RWB-30 (unwanted) — Unsupported layout.** If the layout does not have
  [the shape shown](description.md#the-shape-shown), then the workbench shall
  show a message that the layout is not supported, in place of the tab control.

## Composition

- **RWB-1 (state) — Shown in an open workspace.** While a workspace is open, the
  application shall show the tab control with the deck of the shown `sections`
  node in its panel, together filling the window below the workspace name.

## Tabs

- **RWB-2 (event) — Added tab is selected.** When the user adds a tab on either
  row, the workbench shall append it to that row and select it. A new tab in the
  first row shall hold a second row with one tab, selected. A new tab in the
  second row shall hold no sections and have no focused section. If no tab is
  selected in the first row, then the workbench shall add no tab to the second.
- **RWB-3 (event) — Close a tab.** When the user closes a tab, on either row and
  including the last one, the workbench shall remove it. When the closed tab was
  selected, the workbench shall select the next tab in its row, else the
  previous one, else none; otherwise it shall keep the selection.
- **RWB-4 (state) — Hint without a deck.** While there is no shown `sections`
  node, the workbench shall show a one-line hint in the panel instead of a
  section deck.
- **RWB-5 (ubiquitous) — Selection per second row.** The workbench shall
  remember the selected tab of each second row and restore it when the tab of
  the first row that holds it is selected again.
- **RWB-6 (event) — Reorder tabs.** When the user moves a tab within its row,
  the workbench shall show that row in the new order and keep the selection.

## Sections

- **RWB-7 (ubiquitous) — Sections per tab.** The workbench shall keep for each
  tab of a second row its own sections, with their widths and pinned state, and
  its own focused section.
- **RWB-8 (ubiquitous) — Trailing add section.** The workbench shall show the
  add section as the right-most section of every deck.
- **RWB-9 (event) — Add a section.** When the user activates a section type's
  "Add" button, the workbench shall add a section of that type, at the type's
  default width, before the add section, make it the focused section and reveal
  it.
- **RWB-10 (event) — Remove a section.** When the user activates a section's
  "Remove section" button, the workbench shall remove that section. When the
  removed section was the focused one, the workbench shall make the next section
  of the deck focused, else the previous one, else none; otherwise it shall keep
  the focused section.
- **RWB-31 (state) — Focused add section.** While the add section of a deck has
  been given focus, and since then no other section of that deck has been given
  focus and the `focusedId` of its `sections` node has not changed, the window
  shall treat the add section as the deck's focused section, also after another
  tab was shown (RWB-12), and shall leave the layout unchanged.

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
- **RWB-16 (event) — Content is created on first show.** When the deck holding a
  section is shown and the section has no content yet, the workbench shall have
  the section's type create it. The workbench shall create no content for a
  section whose deck has never been shown since the page was loaded.
- **RWB-17 (state) — Content is kept.** While a section exists and the page is
  not reloaded, the workbench shall keep its content, also while another tab is
  shown, and show that same content when the section is shown again. After a
  reload, content is created anew (RWB-16).
- **RWB-18 (event) — Content is disposed.** When a section is removed, when a
  tab holding it is closed, or when the workbench itself is no longer shown, the
  workbench shall dispose the section's content, and leave the content of the
  sections that remain unaffected.
- **RWB-19 (unwanted) — Unknown section type.** If a section's type is not one
  of the available section types, then the workbench shall show "Unknown section
  type" with the type's id and a "Remove section" button in that section, and
  show the other sections as usual.

## Focus

- **RWB-12 (event) — The shown tab has focus.** When the workbench is first
  shown, or the shown `sections` node changes by any means, the workbench shall
  move focus to the focused section's element of the deck it now shows, or to
  the panel when there is none, wherever focus was before.

## Boundaries

- **RWB-11 (ubiquitous) — Nothing persisted.** The application shall not store
  the layout outside the memory of the process, so that a workspace opened in a
  newly started process shows one tab in each row and a deck with two
  placeholder sections. A reload does not end the process, so it keeps the
  layout (RWB-29).

## Open seeds (not yet specified)

- **Real content** in tabs (see [Projects](../projects/_index.md)).
- **Persisting** the layout across restarts of the app.
- **Rendering any tree**, not only
  [the shape shown](description.md#the-shape-shown).
- **Adding and removing sections from the deck itself** (see the
  [Section deck](../section-deck/requirements.md#open-seeds-not-yet-specified)
  seeds).
- **Keeping the scroll position** of a deck across a tab switch.
