# Tab control — Description

The **Tab control** is a presentational React component: the parent owns all state, passes the tab
tree and the selected ids in, and receives every change through a callback. The control never
removes, adds or selects a tab by itself, and never touches Electron or IPC.

## The two levels

- **Outer row** — the top-level tabs. Each outer tab owns an **inner row**.
- **Inner row** — the tabs of the selected outer tab.
- **Panel** — one panel, labelled by the selected inner tab, or by the selected outer tab when it
  has no inner tabs.

The control receives one `selectedInnerId`, for the selected outer tab; remembering the inner
selection of the other outer tabs is the parent's job.

## Interaction model

- **Selection follows keyboard movement.** A movement command moves focus to the adjacent, first or
  last tab (roving tabindex; the selected tab is the default tab stop) and reports that tab through
  `onSelect` when it is not selected. The `activate` command remains for a focused tab that is not
  selected. The control holds no selection: a parent that ignores `onSelect` leaves the selection
  where it was.
- **Three focus regions:** the outer row, the inner row and the panel. A direction along a row's
  axis moves to the adjacent tab and does not wrap. A direction across the axis, or along it past
  the first or last tab, moves focus to the nearest region lying in that direction, judged from the
  regions' rendered rectangles; with none there, nothing happens.
- **Entering a region.** A row takes focus on its selected tab, else its first tab; a row with no
  tabs is skipped. The panel takes focus on the panel element itself (`tabindex="-1"`), never on its
  content.
- **The panel is in normal mode.** While the panel element itself has focus, the four directions
  still work; the other commands do nothing. A key event whose target is inside the panel's content
  is never handled by the control.
- **Close and add are opt-in.** A tab shows a close button only when its `closable` is true and
  `onClose` is given; a level shows an add button only when `onAdd` is given. After a close, the
  pure helper `selectionAfterClose` picks the next tab, else the previous, else none; the control
  moves focus to that tab when the closed tab held focus.
- **Reorder is opt-in and within a row.** Only when `onReorder(level, id, toIndex)` is given, the
  four move commands move the focused tab one place along its row's axis (no wrapping; across the
  axis does nothing), and a pointer drag starting after 4px of movement moves it to the drop
  position; below 4px a press is a click. The control never reorders itself: the parent applies the
  move (the pure helper `moveItem`). `toIndex` is the tab's index in its row after the move (its
  final position, as `moveItem` applies it). A drop that would not change the tab's index reports
  nothing: no `onReorder`, no announcement. `Escape` mid-drag and pointer cancel end the drag with no
  callback; `Escape` here is fixed, not a keymap command: while a drag is in progress the control consumes it
  (stops it propagating) to cancel the drag, and outside a drag `Escape` is untouched. Focus stays on the moved tab, and a
  visually hidden `aria-live="polite"` region announces the move, worded by
  `Moved <label> to position <position> of <total>` (`position` is 1-based) unless
  `announceMove(label, position, total)` overrides it. A tab never leaves its row.
- **Overflow scrolls.** A row that does not fit scrolls along its axis and the focused tab is
  scrolled into view. There is no overflow menu.

## Keymap model

Keys are data. The control handles a key only by resolving it through a keymap; no key is
hardcoded.

- **Commands:** `left`, `right`, `up`, `down`, `first`, `last`, `activate`, `close`, `add`, `moveLeft`, `moveRight`, `moveUp`, `moveDown`. The
  movement commands are spatial, not next/previous, so they stay correct when CSS moves or turns a
  row.
- **Chord format:** `[Ctrl+][Alt+][Shift+][Meta+]<key>` — modifiers in that order, `<key>` is
  `KeyboardEvent.key` (space is `Space`). Chords are literal and matched exactly, modifiers
  included.
- **Override:** `keymap?: Partial<Keymap>` is merged over `defaultKeymap` per command. A supplied
  command replaces its default chords entirely; an empty array disables the command.

Default keymap:

| Command     | Chords                        |
| ----------- | ----------------------------- |
| `left`      | `h`, `ArrowLeft`              |
| `down`      | `j`, `ArrowDown`              |
| `up`        | `k`, `ArrowUp`                |
| `right`     | `l`, `ArrowRight`             |
| `first`     | `Home`                        |
| `last`      | `End`                         |
| `activate`  | `Enter`, `Space`              |
| `close`     | `Delete`                      |
| `add`       | `Insert`                      |
| `moveLeft`  | `Shift+H`, `Shift+ArrowLeft`  |
| `moveDown`  | `Shift+J`, `Shift+ArrowDown`  |
| `moveUp`    | `Shift+K`, `Shift+ArrowUp`    |
| `moveRight` | `Shift+L`, `Shift+ArrowRight` |

The control accepts a keymap and nothing more: no settings UI, no persistence, no global shortcuts.
The app-wide shortcut scheme is an open seed of the [Shell](../shell/requirements.md).

## CSS contract

The CSS contract is public API: a consumer changes layout and theme from a stylesheet alone, with no
prop change. CSS is global, so the block name `tab-control` is unique app-wide.

### Rendered structure

```
.tab-control                                      data-testid="tab-control", grid
  .tab-control__list.tab-control__list--outer     role="tablist"
    .tab-control__item                            role="presentation"
      .tab-control__tab                           role="tab", button
      .tab-control__close                         button, tabindex="-1"
    .tab-control__add                             button
    .tab-control__drop-indicator                  shown at the target gap during a drag
  .tab-control__list.tab-control__list--inner     role="tablist"
    (same children)
  .tab-control__panel                             role="tabpanel", tabindex="-1"
```

The close button is a sibling of the tab, not a child, because interactive content inside
`role="tab"` is invalid; the keyboard path to close is the `close` command. Level is a BEM modifier
(`--outer`, `--inner`); state is styled through ARIA attributes (`aria-selected`) and `data-dragging`
(`"true"` on the `.tab-control__item` being dragged), not modifier classes.

### Grid areas

The root is a grid with three areas: `outer` (the outer list), `inner` (the inner list) and `panel`
(the panel). A consumer moves or resizes them through the layout properties below.

### Layout custom properties

| Property                          | Meaning                                           | Default                   |
| --------------------------------- | ------------------------------------------------- | ------------------------- |
| `--tab-control-areas`             | `grid-template-areas` of the root                 | `'outer' 'inner' 'panel'` |
| `--tab-control-columns`           | `grid-template-columns` of the root               | `1fr`                     |
| `--tab-control-rows`              | `grid-template-rows` of the root                  | `auto auto 1fr`           |
| `--tab-control-outer-orientation` | `horizontal` or `vertical`: axis of the outer row | `horizontal`              |
| `--tab-control-inner-orientation` | `horizontal` or `vertical`: axis of the inner row | `horizontal`              |

The orientation properties are the single source for look, keys and ARIA. Container style queries
turn them into each row's flex direction; the component reads the same computed values to set
`aria-orientation` and to tell which directions run along the row. It reads them in a layout effect
on every render and again on each keydown. Known limit: a stylesheet change with no render and no
keypress leaves `aria-orientation` stale until the next of either.

### Theming custom properties

Each defaults to a theme token, so X-3 holds; a consumer overrides the property, not the rule.

| Property                         | Meaning                          | Default                   |
| -------------------------------- | -------------------------------- | ------------------------- |
| `--tab-control-bg`               | background of the control        | `var(--color-bg)`         |
| `--tab-control-text`             | tab text                         | `var(--color-text)`       |
| `--tab-control-text-muted`       | unselected tab text, close glyph | `var(--color-text-muted)` |
| `--tab-control-border`           | borders                          | `var(--color-border)`     |
| `--tab-control-selected-bg`      | background of the selected tab   | `var(--color-surface)`    |
| `--tab-control-indicator`        | selected-tab indicator and focus | `var(--color-accent)`     |
| `--tab-control-gap`              | gap between tabs                 | `var(--space-1)`          |
| `--tab-control-tab-padding`      | padding inside a tab             | `var(--space-2)`          |
| `--tab-control-radius`           | corner radius                    | `var(--radius)`           |
| `--tab-control-drop-indicator`   | drop indicator while dragging    | `var(--color-accent)`     |
| `--tab-control-dragging-opacity` | opacity of the dragged item      | `0.5`                     |
