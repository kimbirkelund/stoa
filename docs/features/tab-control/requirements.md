# Tab control — Requirements

Behavioral requirements for the tab control (feature code `TC`). See
[conventions](../../conventions.md) for the ID scheme and [foundations](../../_index.md#foundations)
for `C-*`/`X-*`. Terms (commands, chords, regions) are defined in [description](description.md).

## Structure and selection

- **RTC-1 (ubiquitous) — Two levels and one panel.** The tab control shall present an outer row of
  tabs, an inner row of tabs for the selected outer tab, and one panel for the selected tab.
- **RTC-2 (event) — Select by pointer.** When the user clicks a tab in either row, the tab control
  shall report that tab's level and id through `onSelect`.

## Keyboard focus

- **RTC-3 (event) — Move focus between tabs.** When the user issues a direction command along a
  row's axis while a tab has focus, the tab control shall move focus to the adjacent tab in that row
  without wrapping; when the user issues `first` or `last`, the tab control shall move focus to the
  first or last tab of that row.
- **RTC-4 (event) — Activation follows focus.** When a movement command (RTC-3, RTC-5) moves focus to
  a tab that is not selected, the tab control shall report that tab through `onSelect`; when the user issues
  `activate` while a tab has focus, the tab control shall report that tab through `onSelect`; focus
  that arrives by other means shall not select.
- **RTC-5 (complex) — Move focus between rows and the panel.** While a tab or the panel element has
  focus, when the user issues a direction command across the row's axis, or along it past the first
  or last tab, the tab control shall move focus to the nearest of the outer row, the inner row and
  the panel that lies in that direction by rendered position, and shall do nothing when none does.
  The tab control shall not handle a key event whose target is inside the panel's content.

## Close and add

- **RTC-6 (complex) — Close.** Where a tab is closable and `onClose` is given, the tab control
  shall show a close button on that tab, and when the user activates the button or issues `close`
  while the tab has focus, shall report the tab through `onClose`; when the closed tab held focus,
  the tab control shall then move focus to the next tab, else the previous, else none.
- **RTC-7 (complex) — Add.** Where `onAdd` is given, the tab control shall show an add button on
  each level, and when the user activates the button or issues `add` while a tab of that level has
  focus, shall report the level through `onAdd`.

## Keymap

- **RTC-8 (ubiquitous) — Configurable keymap.** The tab control shall resolve every keyboard
  command through a keymap merged over the default keymap per command, such that a supplied command
  replaces its default chords, an empty binding disables the command, and a key with no command is
  left unhandled and not prevented.

## Layout and theming

- **RTC-9 (state) — Orientation from CSS.** While a level's orientation custom property is
  `vertical`, the tab control shall run that row's tabs vertically, treat up and down as along the
  row, and set `aria-orientation="vertical"` on it; otherwise it shall do the same for horizontal
  and left and right.
- **RTC-10 (ubiquitous) — Layout through CSS.** The tab control shall let a consumer change the
  position and orientation of each row and the panel through the documented CSS contract alone,
  with no prop change.
- **RTC-11 (ubiquitous) — Theming through custom properties.** The tab control shall take its
  colours, gap, padding and radius from the documented theming custom properties, each defaulting
  to a shared theme token (X-3).

## Accessibility and boundaries

- **RTC-12 (ubiquitous) — ARIA tabs pattern.** The tab control shall expose each row as a
  `tablist`, each tab as a `tab` with `aria-selected` and `aria-controls`, and the panel as a
  `tabpanel` labelled by its selected tab, with a roving tabindex per row.
- **RTC-13 (ubiquitous) — Electron-free and controlled.** The tab control shall hold no tab or
  selection state of its own, shall report every change through a callback, and shall not access
  Electron or IPC.

## Reordering

- **RTC-14 (complex) — Reorder by keyboard.** Where `onReorder` is given, when the user issues
  `moveLeft`, `moveRight`, `moveUp` or `moveDown` along a row's axis while a tab has focus, the tab
  control shall report the tab's level, id and the index one place in that direction through
  `onReorder`, without wrapping and without leaving the row; a move command across the axis, or past
  the first or last tab, shall do nothing.
- **RTC-15 (complex) — Reorder by pointer.** Where `onReorder` is given, when the user presses a tab
  and moves the pointer 4px or more and then releases it, the tab control shall report the tab's
  level, id and the index of the drop position within the same row through `onReorder`, except that
  a drop that leaves the tab's index unchanged shall report nothing; a press and
  release below 4px of movement shall select the tab as before.
- **RTC-16 (complex) — Cancel a drag.** While a drag is in progress, when the user presses `Escape`
  or the pointer is cancelled, the tab control shall end the drag without calling `onReorder`.
- **RTC-17 (event) — Focus follows the moved tab.** When a tab has been moved by keyboard or by
  drop, the tab control shall keep focus on that tab.
- **RTC-18 (event) — Announce the move.** When a move completes, the tab control shall announce the
  moved tab's label, new position and the row's total to assistive technology through a polite live
  region, with wording from `announceMove`, else a default.

## Open seeds (not yet specified)

- **Moving a tab between rows**.
- **Overflow menu** for rows that do not fit.
- **Right-to-left** layouts.
- **Binding to the shell's shortcut scheme** (see the [Shell](../shell/requirements.md) seeds).
- **Insert mode** that hands keys to the panel's content.
