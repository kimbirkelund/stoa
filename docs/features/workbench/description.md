# Workbench — Description

The **Workbench** composes the [Tab control](../tab-control/description.md) and
the [Section deck](../section-deck/description.md) into the body of an open
workspace. Its tabs are **placeholders**: they are not projects. What a section
shows depends on its type.

## Structure

- The tab control has its two rows. Each **outer tab** owns its inner tabs and
  remembers which of them is selected.
- Each **inner tab** owns its list of sections, with their widths and pinned
  state, and its focused section. The panel shows one deck: that of the selected
  inner tab.
- A workbench starts with one outer tab holding one inner tab with two
  placeholder sections.
- A new outer tab starts with one inner tab, selected. A new inner tab starts
  with no sections, so its deck shows only the add section.

## The add section

The right-most section of every deck is titled "Add", is narrow and of fixed
width, and holds only one button per section type: "Add" followed by the type's
label. It is not one of the inner tab's sections: it cannot be removed, and new
sections go in before it. It is an ordinary section to the deck, so it shows a
pin toggle and a resize handle, which have no effect.

## Section types

A **section type** has an id, a label, a default width and optionally a minimum
width, and creates the content of its sections. The workbench is given the
available types and knows none of them itself.

The types come from [plugins](../plugins/description.md). The built-in plugins
contribute these:

| Type        | Button            | Content                                                                           |
| ----------- | ----------------- | --------------------------------------------------------------------------------- |
| Placeholder | "Add placeholder" | A line of text and a "Remove section" button.                                     |
| Terminal    | "Add terminal"    | A running shell; see [Terminal](../terminal/description.md#the-terminal-section). |

Each type's content includes its own "Remove section" button. A section whose
type is not available shows "Unknown section type" and the type's id, and can be
removed as well.

A section's **content** is more than what is drawn: a terminal's content
includes its process. It is therefore created once, when the section's inner tab
is first shown, and lives until the section is gone: removed, its tab closed, or
the workbench itself no longer shown. Switching to another tab and back shows
the same content again. Every section of the shown inner tab counts as shown,
also when it is collapsed to a spine or scrolled out of view.

## State

The state rules live in the pure module `src/shared/workbench.ts`. The content
of sections is not part of that state. Nothing is persisted: opening the
workspace again starts from the beginning. The scroll position of a deck is not
kept across a tab switch.

## Focus

The workbench owns focus when what it shows changes. The tab control never moves
focus, and a deck only moves focus that it already has, so neither would take it
when a workspace opens or a tab is selected. The workbench gives it to the shown
deck's focused section, so key chords work at once. Focus goes to the section,
not into its content.
