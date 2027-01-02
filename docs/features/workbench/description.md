# Workbench — Description

The **Workbench** composes the [Tab control](../tab-control/description.md) and
the [Section deck](../section-deck/description.md) into the body of an open
workspace. Its tabs are **placeholders**: they are not projects. What a section
shows depends on its type.

## The layout

What a workspace shows is its **layout**: a tree of **nodes**. A node is a JSON
object with a `type` and an `id`; everything else in it is defined by its
**layout type**. There are two kinds of node:

- **Containers** hold other nodes. Their types are `tabs` and `sections`.
- **Leaves** are sections. A leaf's `type` is the id of its
  [section type](#section-types), and it holds nothing but `type` and `id`.

A container keeps what it knows about a child in its own entry for that child,
beside the child node. A title belongs to a tab and a width to a deck, not to
the node shown there.

| Type       | Per child                          | For itself                                                                                                        |
| ---------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `tabs`     | `title`, `node`                    | `selectedId`, the selected child or none; `newTab`, what adding a tab creates: title prefix, child type and props |
| `sections` | `title`, `width`, `pinned`, `node` | `focusedId`, the focused child or none                                                                            |

A `width` of `null` means the default width of the child's section type. The
backend does not know the section types' defaults, which live in the window.

### The shape shown

The initial layout is a `tabs` node, holding one `tabs` node, holding one
`sections` node with two placeholder sections. The workbench renders this shape,
with any number of children in each container:

- The root `tabs` node is the first row of the tab control.
- Its selected child, also a `tabs` node, is the second row.
- That node's selected child, a `sections` node, is the deck in the panel. It is
  called the **shown** `sections` node.

The trees that the operations below make from the initial layout all have this
shape. For any other, the workbench shows a message in place of the tab control.

A tab added to the first row holds a `tabs` node with one tab, selected. A tab
added to the second row holds a `sections` node without sections, so its deck
shows only the add section.

### Ids

Only the backend gives out ids. An id is `<type>-<n>`, with `n` from a counter
that is part of the layout, unless whoever adds the node gives an id. A given id
matches `^[a-zA-Z][a-zA-Z0-9_-]*$` and is not an id that any node has or had. An
id belongs to its node for as long as the node exists, and is never used again
after that, whether it was given out or given. The layout therefore includes a
record of every id used so far. The initial layout has the same ids on every
start.

### Operations

The layout changes only through **operations**. An operation is an envelope
`{ node, op, args }`: the id of the node it acts on, the name of the operation
and its arguments. The node does not have to be selected or shown. Its layout
type defines the operations:

| Type       | Operation                | Effect                                                          |
| ---------- | ------------------------ | --------------------------------------------------------------- |
| `tabs`     | `select(child)`          | Select a tab                                                    |
| `tabs`     | `selectPrevious()`       | Select the tab before the selected one                          |
| `tabs`     | `selectNext()`           | Select the tab after the selected one                           |
| `tabs`     | `add(title?, id?)`       | Append the tab that `newTab` describes, and select it           |
| `tabs`     | `close(child)`           | Remove a tab and everything in it                               |
| `tabs`     | `move(child, index)`     | Move a tab within its row                                       |
| `tabs`     | `rename(child, title)`   | Change a tab's title                                            |
| `sections` | `focus(child)`           | Make a section the focused one                                  |
| `sections` | `focusPrevious()`        | Make the section before the focused one the focused one         |
| `sections` | `focusNext()`            | Make the section after the focused one the focused one          |
| `sections` | `add(type, width?, id?)` | Append a section of a section type, and make it the focused one |
| `sections` | `remove(child)`          | Remove a section                                                |
| `sections` | `move(child, index)`     | Move a section within its deck                                  |
| `sections` | `resize(child, width)`   | Change a section's width                                        |
| `sections` | `pin(child, pinned)`     | Pin or unpin a section                                          |

`child` is the id of a child of the node. Leaves have no operations. There is no
UI for `rename`, nor for `move` on a `sections` node.

The four relative operations, `selectPrevious`, `selectNext`, `focusPrevious`
and `focusNext`, stop at the first and the last child and then change nothing.
They are for scripts only: the window works out the target of a relative move
from what it renders, which includes [the add section](#the-add-section), and
sends `select` or `focus`. `focusNext` never reaches the add section, which is
not in the layout.

An operation that is carried out results in the new layout and, when it added a
node, the id of that node. For `add` on a `tabs` node that is the node in the
new tab. Other processes run the operations as
[commands](../commands/description.md#of-the-layout).

## The add section

The right-most section of every deck is titled "Add", is narrow and of fixed
width, and holds only one button per section type: "Add" followed by the type's
label. It is not a node of the layout: it cannot be removed or be the
`focusedId`, and new sections go in before it. It is an ordinary section to the
deck, so it shows a pin toggle and a resize handle, which have no effect.

The user can move focus to the add section like to any other. That it is focused
is not part of the layout: the window remembers it for each `sections` node, and
the node's `focusedId` stays as it was. While it is remembered, the workbench
gives the deck the add section's id as the focused one. The window forgets it
when another section of the deck gets focus or the node's `focusedId` changes,
and on a reload. The add section's id is one that no node can have.

## Section types

A **section type** has an id, a label, a default width and optionally a minimum
width, and creates the content of its sections. Its id is the `type` of the
leaves it provides for, so it cannot be `tabs` or `sections`, which are reserved
for the containers (RPL-57). The workbench is given the available types and
knows none of them itself.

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
includes its process. It is therefore created once, when the section's deck is
first shown, and lives until the section is gone: removed, its tab closed, or
the workbench itself no longer shown. Switching to another tab and back shows
the same content again. Every section of the shown `sections` node counts as
shown, also when it is collapsed to a spine or scrolled out of view.

Content lives in the window's page, not in the layout. A reload of the window
therefore keeps the sections but not their content, which is created anew: a
terminal section comes back with a new shell.

## State

The backend owns the layout and holds it for as long as the process runs. A
reload of the window therefore keeps it. Closing the window quits the process
(RWS-16), and the layout is gone with it.

A window keeps a mirror of the layout. It applies the user's operations to the
mirror at once and sends them to the backend, which applies them to the layout
and sends the result to the window of the process. The exception is an operation
that needs a new id: its result shows when the backend has answered. See
[Architecture](../../architecture.md#the-layout) for how the two are kept in
step.

Nothing is persisted: when the app is started again, the workspace starts from
the initial layout. The scroll position of a deck is not part of the layout, and
is kept neither across a tab switch nor across a reload.

## Focus

The workbench owns focus when what it shows changes. The tab control never moves
focus, and a deck only moves focus that it already has, so neither would take it
when a workspace opens or a tab is selected. The workbench gives it to the shown
deck's focused section, so key chords work at once. Focus goes to the section,
not into its content.
