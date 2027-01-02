# Section deck — Description

The **Section deck** is a presentational React component: the parent owns the
sections, their widths and their pinned state, and receives every change through
a callback. The deck holds no section, width or pinned state and never touches
Electron or IPC. It keeps two things itself: the scroll position, which lives in
the DOM (a native horizontal scroll container), and which section is the
[focused section](#focused-section), unless the parent gives it.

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

The content decides its size: whoever supplies the content supplies its initial
`width` and its `minWidth` and `maxWidth` with it. The user then resizes within
those bounds, and the parent stores the result.

## Layout model

All positions are along the horizontal axis, measured from the deck's left edge.
The rules live in the pure module `src/shared/sections.ts`.

- **Natural position.** A section's natural position is the sum of the widths
  before it, minus the scroll offset. Scrolled to the start, every section is at
  its natural position and none overlaps another.
- **Stack size and stack position.** The stack size of an unpinned section is
  the spine width (at most its width); of a pinned section, its full width. A
  section's stack position is the sum of the stack sizes of the sections before
  it.
- **Rest offset.** A section sits at its natural position until it reaches its
  **rest offset**, then stays there while later sections slide over it. Later
  sections are drawn above earlier ones. The rest offset is the stack position
  minus a shift (see centring below), so it is never right of the stack
  position.
- **Visible width.** The distance to the next section's left edge, at most the
  section's width. The last section is never covered.
- **Spine.** An unpinned section is **collapsed** when its visible width is at
  most the spine width: all that shows is its spine, a narrow full-height strip
  at the section's left edge with the title rotated to run top to bottom and the
  icon above it. The spine's opacity is
  `clamp(1 - (visible - spine) / fade, 0, 1)`, with the fade distance `fade`
  fixed at twice the spine width: 0 while the visible width is at least spine
  plus fade, 1 at the spine width, linear between. A pinned or uncovered section
  has opacity 0.
- **Priority.** When the deck's width runs out, from highest priority: the
  section coming to rest is fully visible; pinned sections are fully visible;
  the section coming to rest is centred; spines are visible. A lower priority
  gives way to a higher one.
- **Pinned.** A pinned section keeps its place in the order, takes its full
  width in the stack, has no spine, and is never covered. It is a wall for what
  lies to its right: a collapsed section right of it, when pushed, slides under
  it and disappears there, and does not push it. A pinned section is pushed out
  over the left edge only when a later section could not otherwise be fully
  visible in the deck, so a pinned section stays in view for as long as
  possible. Spines left of a pinned section move only when the pinned section
  itself is pushed.
- **Centred before covered.** Before the next section covers it, a section is
  fully visible and as near to centred in the deck's full width as the pinned
  sections before it allow. With `centred = max(0, (deck width - width) / 2)`
  and `fit = max(0, deck width - width)`, the rest offset is
  `min(min(max(wall, centred), fit), limit)`. A section wider than the deck
  counts as centred at the left edge. The `limit` is the previous section's rest
  offset plus its stack size (0 for the first section), so no gap opens behind a
  spine. The `wall` is the right edge, at rest, of the nearest pinned section
  before this one, 0 when there is none: after a pinned section
  `wall = rest + width`, after an unpinned one `wall = min(wall, rest)`. A
  section therefore rests as near to centred as the pinned sections before it
  allow, and moves into them only when it would not fit. With no pinned section
  the wall is 0 and the rest offset is the stack position minus a shift that
  never decreases along the order. Positions are not rounded.
- **Last section wider than the deck.** The model rests it at offset 0, the
  centred position of a section wider than the deck. At maximum scroll, however,
  a sticky element cannot pass its containing block, so it sits at its natural
  position instead: widths `[300, 300, 500]` in a 400 wide deck give it a left
  edge of -100, and its right part is reached by scrolling. The stack entries it
  would push are off screen either way, so the stack looks the same.
- **Scrolling out.** A section arriving closer than the previous entry's stack
  size pushes that collapsed entry left, and so on down the stack, each keeping
  its stack size. Walking from last to first with `base = max(natural, rest)`,
  and carrying `soft` and `hard`, both starting at infinity: an unpinned section
  has `left = min(base, soft - stack size)`, then `hard = min(hard, base)` and
  `soft = left`; a pinned section has `left = min(base, hard - width)`, then
  `hard = left` and `soft = left`. Collapsed entries therefore leave over the
  left edge, leftmost first, or slide under a pinned section to their left; a
  pinned section leaves over the left edge only when a later section could not
  otherwise be fully visible.
- **Fully visible.** A section is fully visible when neither the deck's edges
  nor another section, a later one over it or a pinned one it slides under, hide
  any part of it, give or take a pixel. A section wider than the deck can never
  be; it counts as fully visible while it fills the deck.
- **Reveal.** Activating a spine, or moving focus, reveals the section. When it
  is fully visible the deck does not scroll. Otherwise the deck scrolls to the
  section's natural position at the start of the scroll range minus
  `max(rest offset, centred)`, clamped to the scroll range: the section is then
  in the middle of the deck, or beside a pinned section that reaches past the
  middle. The rest offset exceeds `centred` only because of such a pinned
  section. Once revealed, a section is fully visible, so revealing it again does
  not scroll. Leaving content (`leaveContent`) does not scroll the deck.
- **Smooth reveal.** The scroll takes 200ms, fast at first and then slowing
  down; it is a jump when the user prefers reduced motion
  (`prefers-reduced-motion: reduce`). Focus does not wait for it. A reveal that
  starts while another is under way is judged by where that one will end, and
  takes over from where the deck is. A scroll begun after the reveal, by wheel,
  trackpad, scrollbar or key, ends it. What is left of an earlier scroll does
  not: wheel events less than 150ms apart count as one scroll, momentum
  included, and the reveal holds the deck at its end until those from before it
  have stopped. A change of the sections or the deck's width sends the reveal on
  to the section's new offset.

## Focused section

A deck with any section always has exactly one **focused section**: the first
one to begin with, and the same one, by id, across renders. The deck keeps this
itself, unless the owner does (see owner-held focus below).

- **Focus sits on the section element**, not inside its content. The focused
  section's element has `tabIndex` 0 and the others -1, so the deck's sections
  share one tab stop; the deck's root is not a tab stop. Every section element
  carries `data-normal-mode`, so an enclosing
  [Tab control](../tab-control/description.md) handles its own chords while a
  section has focus.
- **Moving focus.** `focusPrevious` and `focusNext` (see [Keymap](#keymap))
  focus the section before or after the focused one, also when it is collapsed,
  and reveal it, which opens it. They act once per key event, so a held key
  moves on with each repeat.
- **At the ends** focus stops: the key is consumed and nothing moves. With the
  `wrap` prop (default `false`) set to `true` it continues from the other end.
- **Into the content and back.** `enterContent` (`i`) on a section element
  focuses the first element in the tab order of that section's content; the
  header and the resize handle are not content. Disabled, hidden and inert
  elements, those with `tabindex="-1"` and scroll containers that are in the tab
  order only because they scroll do not count. When there is none, or the
  section is collapsed, focus stays, and the key is consumed all the same.
  `leaveContent` (`Escape`) from inside content focuses the element of the
  section that holds it, so the two are inverses.
- **Entering a section.** When focus enters a section, on its element or
  anything inside it and by any means, that section becomes the focused section
  and focus stays where it landed.
- **Clicking a section.** A click on a part of a section that is not in an
  element that can take focus, such as plain content, focuses the section
  element, so the deck's keys work afterwards. This holds also when the content
  overflows, where the browser could otherwise focus the content scroller.
  Selecting text with the mouse keeps working.
- **Removal.** When the focused section is removed, the section now at its index
  becomes the focused section, or the last one when there is none at that index.
  If the removed section had focus, on its element or inside it, the deck
  focuses the new focused section's element and reveals it; otherwise focus
  stays where it is and the deck does not scroll.
- **Owner-held focus.** With the optional `focusedId` prop the owner decides
  which section is focused; an id that is not in the list leaves the choice to
  the deck's own rules. `onFocusChange(id)` reports each change the deck makes
  itself, once: by key, from a spine, by focus entering a section and after a
  removal. The initial focused section and changes that came through `focusedId`
  are not reported. The owner takes up a reported id synchronously, in
  `onFocusChange`; it may persist it asynchronously. One that updates
  `focusedId` later pulls focus back in between, and one that never does keeps
  its section as the focused one, although DOM focus has moved.
- **Handle.** Through a `ref` the owner gets a handle with three functions,
  which work without a key press, wherever focus is. `enterContent()` moves
  focus into the focused section's content, to the element that the
  `enterContent` key would focus
  ([RCM-23](../commands/requirements.md#window-only-commands)). `leaveContent()`
  moves focus from inside that content to the section element (RCM-24).
  `scrollBy(direction)`, with `left` or `right`, jumps the deck by one step of
  40px, or by what is left of the scroll range (RCM-22); it does not animate,
  and it ends a keyboard scroll. `enterContent()` and `scrollBy()` first move
  the deck to where a reveal under way ends, so that their result does not
  depend on how far it has come. Each does nothing when there is nothing to act
  on (RCM-25).
- **Replacing the sections.** An owner that shows several lists in one deck,
  such as one per tab, remembers each list's focused id and passes it together
  with that list; for a list not shown before it passes the first section's id.
  When the new list shares no id with the old one, the deck brings the focused
  section into view at once, without animation, wherever focus is, and moves
  focus to it if focus was in the deck. Nothing is reported, so no remembered id
  is overwritten. The deck does the same for its view when it is first shown.
- **Lists that load in steps.** While the remembered section is not in the list,
  the deck focuses another without reporting it; when the remembered one
  arrives, the deck follows it. An empty list has nothing to focus, so focus in
  the deck is lost to the page; the deck takes it up again with the next
  sections, unless something else has focus by then. For a list that stays empty
  the owner places the focus, or keys reach neither the deck nor a tab control
  around it.
- **Ids shared between lists.** The deck recognises a replacement by the ids
  alone. When lists share ids, it sees only sections added or removed, or
  nothing at all, and it still follows `focusedId`, but with a smooth reveal.
  Ids that are unique across the lists avoid this.

## Interaction

- **Scroll** by wheel, trackpad, scrollbar, or the keyboard. While a section
  element has focus, `scrollLeft` and `scrollRight` scroll the deck smoothly
  once a custom keymap binds them (see [Keymap](#keymap)): a tap moves 40px, and
  holding the key keeps it moving until release, the section element losing
  focus or the end of the scroll range. The latest key pressed sets the
  direction; when it is released while an earlier scroll key is still held, that
  key's direction resumes. Keys are told apart by physical key, so Shift or Caps
  Lock cannot leave a scroll running, and a scroll key's own repeat events do
  nothing.
- **Keys** are handled only when a section element of this deck is the target,
  with one exception. A key pressed in a section's content, a spine, a pin
  toggle, a resize handle or a nested deck is not handled, so content receives
  every key but those bound to `leaveContent`.
- **Leaving content.** A `leaveContent` key, `Escape` by default, pressed inside
  a section's content is taken by the deck before the content sees it (in the
  capture phase) and consumed. Content that needs `Escape` itself does not get
  it unless a keymap rebinds the command; `Shift+Escape` does reach the content.
  While an input method is composing text the key stays with the content, so
  `Escape` cancels the composition. With nested decks it leaves to the innermost
  section whose content holds the focused element, through that section's own
  deck, and an outer deck leaves it alone; from an inner deck's section element,
  spine, pin toggle or resize handle it leaves to the outer section.
- **Consumed keys.** A handled key is consumed even at the end of the scroll
  range or at the first or last section; a key with no command is left alone and
  bubbles. A scroll command with an empty binding, the default, leaves the arrow
  keys to the browser's own scroll.
- **Pin** is opt-in: a section's header shows a pin toggle only when
  `onPinChange` is given.
- **Resize** is opt-in: a section shows a resize handle on its right edge only
  when `onResize` is given. Dragging the handle reports the start width plus the
  pointer's travel; with the handle focused, `ArrowLeft` and `ArrowRight` report
  the width 16px narrower or wider, `Home` the minimum, and `End` the maximum
  when there is one. Every reported width is rounded and clamped to the
  section's bounds (the minimum wins over a smaller maximum), and a width equal
  to the current one is not reported. The handle consumes those four keys even
  at a bound, so the deck does not scroll instead. Only unmodified presses are
  consumed: a modified one, such as `Shift+ArrowRight`, is left alone so
  app-wide shortcuts keep working. These keys are fixed, not a keymap.
- **Collapsed content is inert.** The body and the resize handle of a collapsed
  section take no focus and no pointer input; its spine does.
- **Accessible names.** The deck is a `role="group"` named by its `label` prop
  and is not a tab stop; each section is a focusable `<section>` labelled by its
  title (a `span`, so the deck imposes no heading level); a spine is named
  `Show <title>`, a pin toggle `Pin <title>` with `aria-pressed`, a resize
  handle `Resize <title>` with `aria-valuenow`, `aria-valuemin` and
  `aria-valuemax`.

## Keymap

Keys are data, as in the
[Tab control](../tab-control/description.md#keymap-model): the deck handles a
key only by resolving it through a keymap.

- **Commands:** `focusPrevious`, `focusNext`, `scrollLeft`, `scrollRight`,
  `enterContent`, `leaveContent`.
- **Chord format:** `[Ctrl+][Alt+][Shift+][Meta+]<key>`, with `<key>` the
  `KeyboardEvent.key`. Chords are literal and matched exactly, modifiers
  included, so `Shift+L` matches nothing by default.
- **Override:** `keymap?: Partial<DeckKeymap>` is merged over the default keymap
  per command. A supplied command replaces its default chords entirely; an empty
  array disables the command.
- **Precedence:** a chord bound to several commands goes to the first of them in
  the order `focusPrevious`, `focusNext`, `scrollLeft`, `scrollRight`,
  `enterContent`. Reusing `h` and `l` for scrolling therefore means emptying or
  rebinding the focus commands as well. `leaveContent` acts only inside content
  and the others only on a section element, so they can share a chord.

Default keymap:

| Command         | Chords   |
| --------------- | -------- |
| `focusPrevious` | `h`      |
| `focusNext`     | `l`      |
| `scrollLeft`    | none     |
| `scrollRight`   | none     |
| `enterContent`  | `i`      |
| `leaveContent`  | `Escape` |

The scroll commands have no default keys because moving focus already brings
sections into view; a custom keymap can bind them. `j` and `k` are left unbound
for later work (see the
[open seeds](requirements.md#open-seeds-not-yet-specified)).

Keyboard scrolling is driven by the deck's own animation, not by the key repeat:
a tap moves 40px, in about 110ms, and a held key moves 360px per second.
Revealing, pinning and resizing keys are not part of the keymap.

## CSS contract

CSS is global, so the block name `section-deck` is unique app-wide.

### Rendered structure

```
.section-deck                          data-testid="section-deck", role="group", scroll container
  .section-deck__track
    .section-deck__section             <section>, data-collapsed, data-pinned, data-normal-mode, tabindex
      .section-deck__spine             button (unpinned only), data-shown; icon and title
      .section-deck__body              inert while collapsed
        .section-deck__header
          .section-deck__icon
          .section-deck__title
          .section-deck__pin           button, aria-pressed
        .section-deck__content
      .section-deck__resize            role="separator", focusable
```

State is styled through `data-collapsed="true"`, `data-pinned="true"` and ARIA
attributes, not modifier classes.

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

The deck reads the spine width from a rendered spine (falling back to 40 when
none exists); a hidden spine keeps its box (`visibility: hidden`) so it can be
measured. The stylesheet is thus the single source. Properties the component
writes itself carry a `--_section-deck-` prefix and are private. Sections are
`position: sticky` with `left` at the rest offset; the push is a `translateX`. A
pinned section (`data-pinned="true"`) has `z-index: 1`, so it paints above the
unpinned sections that slide under it, and casts a shadow to its right as well
as to its left (the first section casts none to its left), from the same
`--section-deck-shadow` property.
