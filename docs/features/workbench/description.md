# Workbench — Description

The **Workbench** composes the [Tab control](../tab-control/description.md) and the
[Section deck](../section-deck/description.md) into the body of an open workspace. Its content is
**placeholder**: the tabs are not projects, and a section shows a line of text and a button to
remove it.

## Structure

- The tab control has its two rows. Each **outer tab** owns its inner tabs and remembers which of
  them is selected.
- Each **inner tab** owns its list of sections, with their widths and pinned state, and its focused
  section. The panel shows one deck: that of the selected inner tab.
- A workbench starts with one outer tab holding one inner tab with two sections.
- A new outer tab starts with one inner tab, selected. A new inner tab starts with no placeholder
  sections, so its deck shows only the add section.

## The add section

The right-most section of every deck is titled "Add", is narrow and of fixed width, and holds only
an "Add section" button. It is not one of the inner tab's sections: it cannot be removed, and new
sections go in before it. It is an ordinary section to the deck, so it shows a pin toggle and a
resize handle, which have no effect.

## State

The state rules live in the pure module `src/shared/workbench.ts`. Nothing is persisted and nothing
crosses IPC: opening the workspace again starts from the beginning. The scroll position of a deck is
not kept across a tab switch.

## Focus

The workbench owns focus when what it shows changes. The tab control never moves focus, and a deck
only moves focus that it already has, so neither would take it when a workspace opens or a tab is
selected. The workbench gives it to the shown deck's focused section, so key chords work at once.
