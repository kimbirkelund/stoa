# Tab control — Description

The **Tab control** is a presentational React component: the parent owns all
state, passes the tab tree and the selected ids in, and receives every change
through a callback. The control never removes, adds or selects a tab by itself,
and never touches Electron or IPC.

## The two levels

- **Outer row** — the top-level tabs. Each outer tab owns an **inner row**.
- **Inner row** — the tabs of the selected outer tab.
- **Panel** — one panel, labelled by the selected inner tab, or by the selected
  outer tab when it has no inner tabs.

The control receives one `selectedInnerId`, for the selected outer tab;
remembering the inner selection of the other outer tabs is the parent's job.

## Interaction model

- **Focus stays on the panel side.** Tabs, close buttons and add buttons never
  take focus, not even when clicked; clicking them still selects, closes and
  adds. This departs from the ARIA tabs pattern, while the roles and
  `aria-selected` stay. The panel element is a tab stop (`tabindex="0"`).
  Selecting, closing, adding or moving a tab never moves focus.
- **Commands act on the selection.** A next, previous or move command acts on
  the selected tab of the level it names. `close` and `add` act on the **active
  tab** and its level: the selected inner tab when the selected outer tab has
  inner tabs, otherwise the selected outer tab. The control holds no selection:
  a parent that ignores `onSelect` leaves the selection where it was.
- **Which keys are handled.** Apart from `Escape` during a drag, the control
  handles a key only when the event target is the panel element itself or an
  element that itself carries the attribute `data-normal-mode`, and the target's
  closest `.tab-control` is this control. The attribute is the contract by which
  other components opt in. Keys from any other element inside the panel, such as
  a text field, are left alone.
- **Row ends.** Next, previous and move commands stop at the first and last tab;
  the key still counts as handled and is prevented. With the `wrap` prop
  (default `false`) set to `true` they wrap to the other end; in a row of one
  tab they still report nothing.
- **A command that cannot act is left alone.** A command whose level has no
  selected tab, which includes an inner command when there are no inner tabs,
  does nothing and its key is not prevented. The same holds for a move command
  without `onReorder`, for `add` without `onAdd`, and for `close` without
  `onClose` or on a tab that is not closable.
- **Close and add are opt-in.** A tab shows a close button only when its
  `closable` is true and `onClose` is given; a level shows an add button only
  when `onAdd` is given. After a close, the parent chooses the new selection;
  the pure helper `selectionAfterClose` picks the next tab, else the previous,
  else none.
- **Reorder is opt-in and within a row.** Only when
  `onReorder(level, id, toIndex)` is given, the four move commands move the
  selected tab of their level one place back or forward, and a pointer drag
  starting after 4px of movement moves the pressed tab to the drop position;
  below 4px a press is a click. The control never reorders itself: the parent
  applies the move (the pure helper `moveItem`). `toIndex` is the tab's index in
  its row after the move (its final position, as `moveItem` applies it). A drop
  that would not change the tab's index reports nothing: no `onReorder`, no
  announcement. `Escape` mid-drag and pointer cancel end the drag with no
  callback; `Escape` here is fixed, not a keymap command: while a drag is in
  progress the control consumes it (stops it propagating) to cancel the drag,
  and outside a drag `Escape` is untouched. A visually hidden
  `aria-live="polite"` region announces the move, worded by
  `Moved <label> to position <position> of <total>` (`position` is 1-based)
  unless `announceMove(label, position, total)` overrides it. A tab never leaves
  its row.
- **Overflow scrolls.** A row that does not fit scrolls along its axis and the
  selected tab is scrolled into view in its row when the selection changes.
  There is no overflow menu.

## Keymap model

Keys are data. The control handles a key only by resolving it through a keymap;
no key is hardcoded.

- **Commands:** those in the table below. They name a level and an order, not a
  direction on screen, so a key keeps its meaning when CSS moves or turns a row.
- **Chord format:** `[Ctrl+][Alt+][Shift+][Meta+]<key>` — modifiers in that
  order, `<key>` is `KeyboardEvent.key` (space is `Space`). Chords are literal
  and matched exactly, modifiers included.
- **Override:** `keymap?: Partial<Keymap>` is merged over `defaultKeymap` per
  command. A supplied command replaces its default chords entirely; an empty
  array disables the command.

Default keymap:

| Command             | Chord     | Effect                                     |
| ------------------- | --------- | ------------------------------------------ |
| `previousOuter`     | `Shift+H` | select the previous top-level tab          |
| `nextOuter`         | `Shift+L` | select the next top-level tab              |
| `previousInner`     | `Shift+J` | select the previous bottom-level tab       |
| `nextInner`         | `Shift+K` | select the next bottom-level tab           |
| `moveOuterPrevious` | `Ctrl+h`  | move the selected top-level tab back       |
| `moveOuterNext`     | `Ctrl+l`  | move the selected top-level tab forward    |
| `moveInnerPrevious` | `Ctrl+j`  | move the selected bottom-level tab back    |
| `moveInnerNext`     | `Ctrl+k`  | move the selected bottom-level tab forward |
| `close`             | `Delete`  | close the active tab                       |
| `add`               | `Insert`  | add a tab at the active tab's level        |

Top-level tabs are the outer row, bottom-level tabs the inner row.

The control accepts a keymap and nothing more: no settings UI, no persistence,
no global shortcuts. The app-wide shortcut scheme is an open seed of the
[Shell](../shell/requirements.md).

## CSS contract

The CSS contract is public API: a consumer changes layout and theme from a
stylesheet alone, with no prop change. CSS is global, so the block name
`tab-control` is unique app-wide.

### Rendered structure

```
.tab-control                                      data-testid="tab-control", grid
  .tab-control__list.tab-control__list--outer     role="tablist"
    .tab-control__item                            role="presentation"
      .tab-control__tab                           role="tab", not focusable
      .tab-control__close                         button, not focusable
    .tab-control__add                             button, not focusable
    .tab-control__drop-indicator                  shown at the target gap during a drag
  .tab-control__list.tab-control__list--inner     role="tablist"
    (same children)
  .tab-control__panel                             role="tabpanel", tabindex="0"
```

The close button is a sibling of the tab, not a child, because interactive
content inside `role="tab"` is invalid; the keyboard path to close is the
`close` command. Level is a BEM modifier (`--outer`, `--inner`); state is styled
through ARIA attributes (`aria-selected`) and `data-dragging` (`"true"` on the
`.tab-control__item` being dragged), not modifier classes.

### Grid areas

The root is a grid with three areas: `outer` (the outer list), `inner` (the
inner list) and `panel` (the panel). A consumer moves or resizes them through
the layout properties below.

### Layout custom properties

| Property                          | Meaning                                           | Default                   |
| --------------------------------- | ------------------------------------------------- | ------------------------- |
| `--tab-control-areas`             | `grid-template-areas` of the root                 | `'outer' 'inner' 'panel'` |
| `--tab-control-columns`           | `grid-template-columns` of the root               | `1fr`                     |
| `--tab-control-rows`              | `grid-template-rows` of the root                  | `auto auto 1fr`           |
| `--tab-control-outer-orientation` | `horizontal` or `vertical`: axis of the outer row | `horizontal`              |
| `--tab-control-inner-orientation` | `horizontal` or `vertical`: axis of the inner row | `horizontal`              |

The orientation properties are the single source for look and ARIA; they do not
affect keys. Container style queries turn them into each row's flex direction;
the component reads the same computed values to set `aria-orientation`, in a
layout effect on every render, and to follow a drag along the row. Known limit:
a stylesheet change with no render leaves `aria-orientation` stale until the
next render.

### Theming custom properties

Each defaults to a theme token, so X-3 holds; a consumer overrides the property,
not the rule.

| Property                         | Meaning                             | Default                   |
| -------------------------------- | ----------------------------------- | ------------------------- |
| `--tab-control-bg`               | background of the control           | `var(--color-bg)`         |
| `--tab-control-text`             | tab text                            | `var(--color-text)`       |
| `--tab-control-text-muted`       | unselected tab text, close glyph    | `var(--color-text-muted)` |
| `--tab-control-border`           | borders                             | `var(--color-border)`     |
| `--tab-control-selected-bg`      | background of the selected tab      | `var(--color-surface)`    |
| `--tab-control-indicator`        | selected-tab indicator, panel focus | `var(--color-accent)`     |
| `--tab-control-gap`              | gap between tabs                    | `var(--space-1)`          |
| `--tab-control-tab-padding`      | padding inside a tab                | `var(--space-2)`          |
| `--tab-control-radius`           | corner radius                       | `var(--radius)`           |
| `--tab-control-drop-indicator`   | drop indicator while dragging       | `var(--color-accent)`     |
| `--tab-control-dragging-opacity` | opacity of the dragged item         | `0.5`                     |
