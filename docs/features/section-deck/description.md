# Section deck — Description

The **Section deck** is a presentational React component: the parent owns the sections, their
widths and their pinned state, and receives every change through a callback. The deck holds no
section state and never touches Electron or IPC. The scroll position is the only state it keeps,
and it lives in the DOM (a native horizontal scroll container).

## A section

| Field      | Meaning                                                            |
| ---------- | ------------------------------------------------------------------ |
| `id`       | Stable identity.                                                   |
| `title`    | Shown in the section's header and on its spine.                    |
| `icon`     | Optional; shown beside the title in the header and on the spine.   |
| `color`    | Optional CSS colour of the header stripe and the spine background. |
| `onColor`  | Optional CSS colour of text and icon drawn on `color`.             |
| `pinned`   | When true the section is never covered.                            |
| `width`    | Current width in px.                                               |
| `minWidth` | Smallest width a resize may report; default 160.                   |
| `maxWidth` | Largest width a resize may report; default unbounded.              |
| `content`  | The component shown in the section.                                |

The content decides its size: whoever supplies the content supplies its initial `width` and its
`minWidth` and `maxWidth` with it. The user then resizes within those bounds, and the parent stores
the result.

## Layout model

All positions are along the horizontal axis, measured from the deck's left edge. The rules live in
the pure module `src/shared/sections.ts`.

- **Natural position.** A section's natural position is the sum of the widths before it, minus the
  scroll offset. Scrolled to the start, every section is at its natural position and none overlaps
  another.
- **Stack size and stack position.** The stack size of an unpinned section is the spine width (at
  most its width); of a pinned section, its full width. A section's stack position is the sum of the
  stack sizes of the sections before it.
- **Rest offset.** A section sits at its natural position until it reaches its **rest offset**, then
  stays there while later sections slide over it. Later sections are drawn above earlier ones. The
  rest offset is the stack position minus a shift (see centring below), so it is never right of the
  stack position.
- **Visible width.** The distance to the next section's left edge, at most the section's width. The
  last section is never covered.
- **Spine.** An unpinned section is **collapsed** when its visible width is at most the spine
  width: all that shows is its spine, a narrow full-height strip at the section's left edge with the
  title rotated to run top to bottom and the icon above it. The spine's opacity is
  `clamp(1 - (visible - spine) / fade, 0, 1)`, with the fade distance `fade` fixed at twice the
  spine width: 0 while the visible width is at least spine plus fade, 1 at the spine width, linear
  between. A pinned or uncovered section has opacity 0.
- **Priority.** When the deck's width runs out, from highest priority: the section coming to rest
  is fully visible; pinned sections are fully visible; the section coming to rest is centred;
  spines are visible. A lower priority gives way to a higher one.
- **Pinned.** A pinned section keeps its place in the order, takes its full width in the stack, has
  no spine, and is never covered. It is a wall for what lies to its right: a collapsed section
  right of it, when pushed, slides under it and disappears there, and does not push it. A pinned
  section is pushed out over the left edge only when a later section could not otherwise be fully
  visible in the deck, so a pinned section stays in view for as long as possible. Spines left of a
  pinned section move only when the pinned section itself is pushed.
- **Centred before covered.** Before the next section covers it, a section is fully visible and as
  near to centred in the deck's full width as the pinned sections before it allow. With
  `centred = max(0, (deck width - width) / 2)` and `fit = max(0, deck width - width)`, the rest
  offset is `min(min(max(wall, centred), fit), limit)`. A section wider than the deck counts as
  centred at the left edge. The `limit` is the previous section's rest offset plus its stack size
  (0 for the first section), so no gap opens behind a spine. The `wall` is the right edge, at rest,
  of the nearest pinned section before this one, 0 when there is none: after a pinned section
  `wall = rest + width`, after an unpinned one `wall = min(wall, rest)`. A section therefore rests
  as near to centred as the pinned sections before it allow, and moves into them only when it would
  not fit. With no pinned section the wall is 0 and the rest offset is the stack position minus a
  shift that never decreases along the order. Positions are not rounded.
- **Last section wider than the deck.** The model rests it at offset 0, the centred position of a
  section wider than the deck. At maximum scroll, however, a sticky element cannot pass its
  containing block, so it sits at its natural position instead: widths `[300, 300, 500]` in a 400
  wide deck give it a left edge of -100, and its right part is reached by scrolling. The stack
  entries it would push are off screen either way, so the stack looks the same.
- **Scrolling out.** A section arriving closer than the previous entry's stack size pushes that
  collapsed entry left, and so on down the stack, each keeping its stack size. Walking from last
  to first with `base = max(natural, rest)`, and carrying `soft` and `hard`, both starting at
  infinity: an unpinned section has `left = min(base, soft - stack size)`, then
  `hard = min(hard, base)` and `soft = left`; a pinned section has `left = min(base, hard - width)`,
  then `hard = left` and `soft = left`. Collapsed entries therefore leave over the left edge,
  leftmost first, or slide under a pinned section to their left; a pinned section leaves over the
  left edge only when a later section could not otherwise be fully visible.
- **Reveal.** Activating a spine scrolls the deck to the section's natural position minus its rest
  offset, clamped to the scroll range, so the section rests fully visible. Focus moves to
  the deck, because the spine that had it hides once the section is uncovered.

## Interaction

- **Scroll** by wheel, trackpad, scrollbar, or the keyboard. While the deck itself has focus (it is
  a tab stop), `scrollLeft` and `scrollRight` scroll it smoothly (see [Keymap](#keymap)): a tap
  moves 40px, and holding the key keeps it moving until release, loss of focus or the end of the
  scroll range. The latest key pressed sets the direction; when it is released while an earlier
  scroll key is still held, that key's direction resumes. Keys are told apart by physical key, so
  Shift or Caps Lock cannot leave a scroll running, and a key's own repeat events do nothing. A key pressed in a section's content, a spine, a pin toggle, a resize handle or a nested
  deck is never handled, so content receives every key. A handled key is consumed even at the end
  of the range; a key with no command is left alone. A command disabled with an empty binding leaves
  its keys to the browser's own scroll.
- **Pin** is opt-in: a section's header shows a pin toggle only when `onPinChange` is given.
- **Resize** is opt-in: a section shows a resize handle on its right edge only when `onResize` is
  given. Dragging the handle reports the start width plus the pointer's travel; with the handle focused,
  `ArrowLeft` and `ArrowRight` report the width 16px narrower or wider, `Home` the minimum, and `End`
  the maximum when there is one. Every reported width is rounded and clamped to the section's bounds
  (the minimum wins over a smaller maximum), and a width equal to the current one is not reported.
  The handle consumes those four keys even at a bound, so the deck does not scroll instead.
  Only unmodified presses are consumed: a modified one, such as `Shift+ArrowRight`, is left alone so
  app-wide shortcuts keep working. These keys are fixed, not a keymap.
- **Collapsed content is inert.** The body and the resize handle of a collapsed section take no
  focus and no pointer input; its spine does.
- **Accessible names.** The deck is a `role="group"` named by its `label` prop and is a tab stop;
  each section is a `<section>` labelled by its title (a `span`, so the deck imposes no heading
  level); a spine is named `Show <title>`, a pin toggle `Pin <title>` with `aria-pressed`, a resize
  handle `Resize <title>` with `aria-valuenow`, `aria-valuemin` and `aria-valuemax`.

## Keymap

Keys are data, as in the [Tab control](../tab-control/description.md#keymap-model): the deck handles
a key only by resolving it through a keymap.

- **Commands:** `scrollLeft`, `scrollRight`.
- **Chord format:** `[Ctrl+][Alt+][Shift+][Meta+]<key>`, with `<key>` the `KeyboardEvent.key`.
  Chords are literal and matched exactly, modifiers included, so `Shift+ArrowRight` matches nothing
  by default.
- **Override:** `keymap?: Partial<DeckKeymap>` is merged over the default keymap per command. A
  supplied command replaces its default chords entirely; an empty array disables the command.

Default keymap:

| Command       | Chords            |
| ------------- | ----------------- |
| `scrollLeft`  | `h`, `ArrowLeft`  |
| `scrollRight` | `l`, `ArrowRight` |

Scrolling is driven by the deck's own animation, not by the key repeat: a tap moves 40px, in about
110ms, and a held key moves 360px per second. Revealing, pinning and resizing keys are not part of
the keymap.

## CSS contract

CSS is global, so the block name `section-deck` is unique app-wide.

### Rendered structure

```
.section-deck                          data-testid="section-deck", role="group", scroll container
  .section-deck__track
    .section-deck__section             <section>, data-collapsed, data-pinned
      .section-deck__spine             button (unpinned only), data-shown; icon and title
      .section-deck__body              inert while collapsed
        .section-deck__header
          .section-deck__icon
          .section-deck__title
          .section-deck__pin           button, aria-pressed
        .section-deck__content
      .section-deck__resize            role="separator", focusable
```

State is styled through `data-collapsed="true"`, `data-pinned="true"` and ARIA attributes, not
modifier classes.

### Custom properties

Each defaults to a theme token, so X-3 holds.

| Property                          | Meaning                                                         | Default                                                  |
| --------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------- |
| `--section-deck-spine-width`      | width of a spine; also the unpinned stack size                  | `40px`                                                   |
| `--section-deck-bg`               | background of a section                                         | `var(--color-bg)`                                        |
| `--section-deck-header-bg`        | background of a section header                                  | `var(--color-surface)`                                   |
| `--section-deck-text`             | text                                                            | `var(--color-text)`                                      |
| `--section-deck-text-muted`       | pin glyph when not pressed                                      | `var(--color-text-muted)`                                |
| `--section-deck-border`           | borders                                                         | `var(--color-border)`                                    |
| `--section-deck-section-color`    | header stripe and spine background                              | `var(--color-accent)`; a section's `color` overrides     |
| `--section-deck-section-on-color` | text on the spine                                               | `var(--color-accent-text)`; `onColor` overrides          |
| `--section-deck-focus`            | focus outline and resize handle highlight                       | `var(--color-accent)`                                    |
| `--section-deck-shadow`           | shadow a section casts on the sections beside it that it covers | `color-mix(in srgb, var(--color-text) 25%, transparent)` |

The deck reads the spine width from a rendered spine (falling back to 40 when none exists); a
hidden spine keeps its box (`visibility: hidden`) so it can be measured. The stylesheet is thus the
single source. Properties the component writes itself carry a `--_section-deck-` prefix and are
private. Sections are `position: sticky` with `left` at the rest offset; the push is a
`translateX`. A pinned section (`data-pinned="true"`) has `z-index: 1`, so it paints above the
unpinned sections that slide under it, and casts a shadow to its right as well as to its left (the first section casts none to its left), from
the same `--section-deck-shadow` property.
