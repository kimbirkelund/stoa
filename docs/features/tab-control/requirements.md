# Tab control — Requirements

Behavioral requirements for the tab control (feature code `TC`). See
[conventions](../../conventions.md) for the ID scheme and
[foundations](../../_index.md#foundations) for `C-*`/`X-*`. Terms (commands,
chords, active tab) are defined in [description](description.md).

## Structure and selection

- **RTC-1 (ubiquitous) — Two levels and one panel.** The tab control shall
  present an outer row of tabs, an inner row of tabs for the selected outer tab,
  and one panel for the selected tab.
- **RTC-2 (event) — Select by pointer.** When the user clicks a tab in either
  row, the tab control shall report that tab's level and id through `onSelect`.

## Keyboard

- **RTC-3 (event) — Select by keyboard.** When the user issues `nextOuter`,
  `previousOuter`, `nextInner` or `previousInner`, the tab control shall report
  the tab after or before the selected tab of that command's level through
  `onSelect`, whatever the orientation of the row.
- **RTC-5 (event) — Accept keys from the panel and marked elements.** When a key
  is pressed, the tab control shall resolve it through the keymap only if the
  event target is the panel element itself or an element that itself carries the
  attribute `data-normal-mode`, and the target's closest tab control is this
  one; it shall leave a key from any other element inside the panel unhandled
  and not prevented.
- **RTC-19 (complex) — Stop or wrap at the row ends.** While `wrap` is `false`,
  which is the default, when a next, previous or move command not excluded by
  RTC-20 would pass the first or last tab of its row, the tab control shall
  report nothing and shall prevent the key; while `wrap` is `true`, it shall
  continue such a command from the other end of the row, except that a command
  that lands on the same tab or index, as in a row of one tab, shall report
  nothing and shall prevent the key.
- **RTC-20 (unwanted) — Command that cannot act.** If a command's level has no
  selected tab, or an inner command is issued when there are no inner tabs, or a
  move command is issued without `onReorder`, or `add` is issued without
  `onAdd`, or `close` is issued without `onClose` or while the active tab is not
  closable, then the tab control shall do nothing and shall not prevent the key.
- **RTC-21 (event) — Show the selected tab.** When the selected tab of a row
  changes, the tab control shall scroll that tab into view in its row.

## Close and add

- **RTC-6 (complex) — Close.** Where a tab is closable and `onClose` is given,
  the tab control shall show a close button on that tab, and when the user
  clicks the button, or issues `close` while that tab is the active tab, shall
  report the tab through `onClose`.
- **RTC-7 (complex) — Add.** Where `onAdd` is given, the tab control shall show
  an add button on each level, and when the user clicks the button, or issues
  `add` while the active tab is on that level, shall report the level through
  `onAdd`.

## Keymap

- **RTC-8 (ubiquitous) — Configurable keymap.** The tab control shall resolve
  every keyboard command through a keymap merged over the default keymap per
  command, such that a supplied command replaces its default chords, an empty
  binding disables the command, and a key with no command is left unhandled and
  not prevented.

## Layout and theming

- **RTC-9 (state) — Orientation from CSS.** While a level's orientation custom
  property is `vertical`, the tab control shall run that row's tabs vertically
  and set `aria-orientation="vertical"` on it; otherwise it shall do the same
  for horizontal.
- **RTC-10 (ubiquitous) — Layout through CSS.** The tab control shall let a
  consumer change the position and orientation of each row and the panel through
  the documented CSS contract alone, with no prop change.
- **RTC-11 (ubiquitous) — Theming through custom properties.** The tab control
  shall take its colours, gap, padding and radius from the documented theming
  custom properties, each defaulting to a shared theme token (X-3).

## Accessibility and boundaries

- **RTC-12 (ubiquitous) — ARIA roles without tab focus.** The tab control shall
  expose each row as a `tablist`, each tab as a `tab` with `aria-selected` and
  `aria-controls`, and the panel as a `tabpanel` labelled by its selected tab.
  Departing from the ARIA tabs pattern, it shall make the panel element a tab
  stop, shall keep tabs, close buttons and add buttons from ever taking focus,
  by keyboard or by pointer, and shall not move focus when a tab is selected,
  closed, added or moved.
- **RTC-13 (ubiquitous) — Electron-free and controlled.** The tab control shall
  hold no tab or selection state of its own, shall report every change through a
  callback, and shall not access Electron or IPC.

## Reordering

- **RTC-14 (complex) — Reorder by keyboard.** Where `onReorder` is given, when
  the user issues `moveOuterPrevious`, `moveOuterNext`, `moveInnerPrevious` or
  `moveInnerNext`, the tab control shall report the level, the id of that
  level's selected tab and the index one place before or after it through
  `onReorder`, without leaving the row.
- **RTC-15 (complex) — Reorder by pointer.** Where `onReorder` is given, when
  the user presses a tab and moves the pointer 4px or more and then releases it,
  the tab control shall report the tab's level, id and the index of the drop
  position within the same row through `onReorder`, except that a drop that
  leaves the tab's index unchanged shall report nothing; a press and release
  below 4px of movement shall select the tab as before.
- **RTC-16 (complex) — Cancel a drag.** While a drag is in progress, when the
  user presses `Escape` or the pointer is cancelled, the tab control shall end
  the drag without calling `onReorder`.
- **RTC-18 (event) — Announce the move.** When a move completes, the tab control
  shall announce the moved tab's label, new position and the row's total to
  assistive technology through a polite live region, with wording from
  `announceMove`, else a default.

## Open seeds (not yet specified)

- **Moving a tab between rows**.
- **Overflow menu** for rows that do not fit.
- **Right-to-left** layouts.
- **Binding to the shell's shortcut scheme** (see the
  [Shell](../shell/requirements.md) seeds).
- **Insert mode** that hands keys to the panel's content.
