# Section deck — Requirements

Behavioral requirements for the section deck (feature code `SD`). See
[conventions](../../conventions.md) for the ID scheme and
[foundations](../../_index.md#foundations) for `C-*`/`X-*`. Terms (natural
position, stack position, stack size, spine, collapsed) are defined in
[description](description.md).

## Layout

- **RSD-1 (ubiquitous) — Sections side by side.** The section deck shall lay its
  sections out left to right in the given order, each at its own width, in a
  horizontally scrollable row, such that at the start of the scroll range no
  section overlaps another.
- **RSD-2 (state) — Later sections cover earlier ones.** While the deck is
  scrolled so that a section's natural position lies left of its rest offset,
  the section deck shall hold that section at its rest offset and draw every
  later section above it.
- **RSD-3 (state) — Spine.** While an unpinned section is covered, meaning its
  visible width is less than its width, and that width is at most the spine
  width plus the fade distance, the section deck shall show that section's
  spine, carrying its title and icon on its colour, at an opacity rising
  linearly from 0 at that width to 1 at the spine width; otherwise it shall hide
  the spine.
- **RSD-4 (ubiquitous) — Fully visible and centred before covered.** The section
  deck shall bring each section to rest fully visible and as near to centred in
  the deck's full width as the pinned sections before it allow, before the next
  section covers it: the section's rest offset shall be the least of three
  values: the larger of the wall and the centred position; the fit; and the
  limit. The centred position is half of the deck width less the section width,
  at least 0. The fit is the deck width less the section width, at least 0. The
  wall is the right edge, at rest, of the nearest pinned section before it, or 0
  when there is none. The limit is the previous section's rest offset plus its
  stack size, or 0 for the first section.
- **RSD-5 (state) — Collapsed sections move left keeping their stack size.**
  While a section lies closer to the previous stack entry than that entry's
  stack size, the section deck shall push that entry left, keeping its stack
  size, and so on down the stack to the nearest pinned section, out over the
  deck's left edge or under that pinned section.

## Pinning

- **RSD-6 (state) — Pinned sections are not covered.** While a section is
  pinned, the section deck shall not cover it, show no spine for it and paint it
  above the sections that slide under it, and shall move it out left over the
  deck's left edge only when a later section could not otherwise be fully
  visible in the deck.
- **RSD-7 (complex) — Pin toggle.** Where `onPinChange` is given, the section
  deck shall show a pin toggle in each section's header reflecting its pinned
  state, and when the user activates it, shall report the section's id and the
  opposite state through `onPinChange`.

## Resizing

- **RSD-8 (complex) — Resize.** Where `onResize` is given, the section deck
  shall show a resize handle on each section's right edge, and when the user
  drags it, or presses `ArrowLeft`, `ArrowRight`, `Home` or `End` while it has
  focus, shall report the section's id and the new width, clamped to the
  section's minimum and maximum width, through `onResize`; a width equal to the
  current one shall not be reported.

## Navigation

- **RSD-9 (event) — Reveal from spine.** When the user activates a spine, the
  section deck shall make that section the focused section, move focus to its
  section element and reveal it (RSD-26).
- **RSD-26 (complex) — Reveal only when needed, to the middle.** When the
  section deck reveals a section that is fully visible, it shall not scroll for
  it. When it reveals any other section, it shall scroll to the offset at which
  that section is in the middle of the deck's full width, or as near to the
  middle as the pinned sections before it allow (RSD-4), clamped to the scroll
  range. A section is fully visible when no part of it is cut off by the deck's
  edges or covered by another section; a section wider than the deck counts as
  fully visible while it fills the deck, and its middle position is the deck's
  left edge. While a reveal is under way, the section deck shall judge the next
  one by the offset at which the one under way will end, and shall scroll on to
  the new offset if there is one.
- **RSD-27 (complex) — Smooth reveal.** When a reveal scrolls the deck, the
  section deck shall move focus at once, without waiting for the scroll, and
  shall scroll smoothly over 200ms, except that while the user prefers reduced
  motion it shall jump. While a reveal is under way, when the deck is scrolled
  by the user or by a scroll key (RSD-14) and that scroll began after the
  reveal, the section deck shall end the reveal where it is. What is left of a
  scroll that began before the reveal, such as trackpad momentum, shall neither
  end the reveal nor move the deck off its end. The handle ends a reveal at once
  at its end position (RSD-32). When the sections or the deck's width change
  during a reveal, the section deck shall go on to the offset at which the
  section now belongs.
- **RSD-32 (complex) — Handle ends a reveal.** While a reveal is under way, when
  the owner calls `enterContent` or `scrollBy` on the section deck's handle, the
  section deck shall first move at once to the offset at which the reveal will
  end, and shall then enter the content of the focused section (RCM-23) or
  scroll by one step from that offset (RCM-22).
- **RSD-10 (state) — Collapsed content is inert.** While a section is collapsed,
  the section deck shall keep its body and resize handle out of the focus order
  and closed to pointer input; its spine remains operable.
- **RSD-18 (ubiquitous) — One focused section.** The section deck shall have
  exactly one focused section whenever it has any section, initially the first,
  and shall keep the same section focused, by id, when it renders again, unless
  the owner gives it (RSD-28).
- **RSD-19 (ubiquitous) — Roving tab stop.** The section deck shall make the
  focused section's element a tab stop, shall keep every other section element
  focusable but out of the tab order, and shall not make the deck's root element
  a tab stop.
- **RSD-20 (ubiquitous) — Normal mode.** The section deck shall mark every
  section element with the attribute `data-normal-mode`, so that an enclosing
  tab control accepts keys from it (RTC-5).
- **RSD-21 (complex) — Move focus by keyboard.** While a section element of the
  deck is the target of a key press, when the key resolves to `focusPrevious` or
  `focusNext`, the section deck shall make the section before or after the
  focused section the focused section, move focus to its section element, also
  when it is collapsed, reveal it (RSD-26), and consume the key. It shall do so
  once per key event, repeats of a held key included. A key pressed in a
  section's content is not handled, with the one exception of a key that
  resolves to `leaveContent` (RSD-31).
- **RSD-22 (complex) — Stop or wrap at the ends.** While `wrap` is `false`,
  which is the default, when a focus command would pass the first or last
  section, the section deck shall leave the focused section unchanged and
  consume the key; while `wrap` is `true`, it shall continue from the other end,
  except that in a deck of one section it shall leave the focused section
  unchanged and consume the key.
- **RSD-30 (complex) — Enter content by keyboard.** While a section element of
  the deck is the target of a key press, when the key resolves to
  `enterContent`, the section deck shall move focus to the first element in the
  tab order of that section's content, leaving out disabled, hidden and inert
  elements, those with `tabindex="-1"`, and scroll containers that are in the
  tab order only because they scroll. It shall consume the key, also when there
  is nothing to enter, because the content has no such element or the section is
  collapsed, and shall then leave focus where it is.
- **RSD-31 (complex) — Leave content by keyboard.** While focus is inside a
  section's content, when the user presses a key that resolves to
  `leaveContent`, the section deck shall move focus to that section's element
  and consume the key before the content receives it, unless an input method is
  composing text, in which case it shall leave the key to the content. With
  nested decks, the section left to shall be the innermost one whose content
  holds the focused element, the key shall be handled by that section's own
  deck, and an outer deck shall leave it alone; from an inner deck's section
  element, spine, pin toggle or resize handle it therefore leaves to the outer
  section. Every other key shall be left to the content.
- **RSD-23 (event) — Adopt the section that focus enters.** When focus enters a
  section, on its element or anything inside it and by any means, the section
  deck shall make that section the focused section and leave focus where it is.
- **RSD-25 (event) — Click focuses the section.** When the user clicks a part of
  a section that is not in an element that can take focus, the section deck
  shall move focus to the section element, also when the section's content
  overflows: the deck's own content scroller shall not take focus from a click.
  Selecting text with the mouse shall keep working.
- **RSD-24 (event) — Focused section removed.** When the focused section is
  removed, the section deck shall make the section now at its index the focused
  section, or the last section when there is none at that index. If the removed
  section's element or anything inside it had focus, the section deck shall move
  focus to the new focused section's element and reveal it (RSD-26); otherwise
  it shall leave focus where it is and not scroll, unless all sections were
  replaced (RSD-29).
- **RSD-28 (complex) — Owner-held focus.** Where `focusedId` is given and is in
  the list, the section deck shall make that section the focused section;
  otherwise it shall choose the focused section itself (RSD-18, RSD-24). When
  `focusedId` changes to another section without a replacement (RSD-29), the
  section deck shall reveal that section (RSD-26) and, if focus was in the deck,
  move focus to its element. Where `onFocusChange` is given, when the section
  deck itself changes the focused section, by key, from a spine, by adoption or
  after a removal, it shall report the new id through `onFocusChange` once; it
  shall not report the initial focused section, a change that came from
  `focusedId`, or a section it focuses in place of a `focusedId` that was not in
  the list before either. When the section `focusedId` names is added later, the
  section deck shall follow it as a changed `focusedId`.
- **RSD-29 (event) — Sections replaced.** When the sections are replaced by a
  list that shares no id with the one before, or the section deck is first
  shown, the section deck shall end any reveal and keyboard scroll under way and
  bring the focused section into view as in RSD-26, but at once, without
  animation, also when focus is outside the deck. If focus was in the deck, it
  shall move focus to the focused section's element; if the list was empty in
  between, it shall do so with the first list that has sections, unless
  something else has focus by then. It shall report nothing through
  `onFocusChange`, also when `focusedId` is not in the new list.
- **RSD-14 (complex) — Keyboard scroll.** While a section element of the deck is
  the target of a key press, when the key resolves to `scrollLeft` or
  `scrollRight`, the section deck shall scroll smoothly in that direction within
  its scroll range and consume the key, also at the end of the range. The scroll
  shall cover at least 40px, also when the key is released sooner (unless RSD-17
  ends it first), and shall continue while the key is held until the key is
  released. A repeat of a held key shall be consumed and neither restart nor
  step the scroll. A key is identified by the physical key, so a modifier or
  Caps Lock changing the character it yields does not change which key is held.
  Whatever the key, the section deck shall leave unhandled a key pressed with
  any other target, such as an element inside a section or a section of a nested
  deck, except for a key that resolves to `leaveContent` (RSD-31).
- **RSD-15 (ubiquitous) — Configurable keymap.** The section deck shall resolve
  its focus, scroll, enter and leave commands through a keymap merged over the
  default keymap per command, such that a supplied command replaces its default
  chords, an empty binding disables the command, and a key with no command is
  left unhandled, neither prevented nor stopped. The default keymap shall bind
  `focusPrevious` to `h`, `focusNext` to `l`, `enterContent` to `i` and
  `leaveContent` to `Escape`, and shall leave `scrollLeft` and `scrollRight`
  unbound. `leaveContent` shall act only inside a section's content and the
  other commands only on a section element, so one chord may serve both.
- **RSD-16 (complex) — Latest key wins.** While a keyboard scroll is under way,
  when the user presses the other scroll key, the section deck shall scroll in
  that direction instead. When the user releases the key that drives the scroll
  while another scroll key is still held, the section deck shall afterwards
  scroll in the direction of the most recently pressed key still held. The
  release of any other key shall not affect the scroll.
- **RSD-17 (complex) — Keyboard scroll stops.** While a keyboard scroll is under
  way, when the section element that has focus loses it, also to another
  section, or the scroll reaches the end of the scroll range in its direction,
  the section deck shall stop it at once, whatever keys are held.

## Theming and boundaries

- **RSD-11 (ubiquitous) — Theming through custom properties.** The section deck
  shall take its colours and spine width from the documented custom properties,
  each colour defaulting to a shared theme token (X-3), and a section's `color`
  and `onColor` shall override the section colours for that section.
- **RSD-12 (ubiquitous) — Accessible structure.** The section deck shall expose
  itself as a named group, each section as a region named by its title, each
  spine and pin toggle as a named button, and each resize handle as a named
  separator carrying its current, minimum and maximum width.
- **RSD-13 (ubiquitous) — Electron-free and controlled.** The section deck shall
  hold no section, width or pinned state of its own, shall report every change
  to them through a callback, shall keep the focused section as internal state
  unless the owner gives it (RSD-28), and shall not access Electron or IPC.

## Open seeds (not yet specified)

- **Configurable keymap** for revealing, pinning and resizing (see the
  [Tab control](../tab-control/description.md) keymap model).
- **Vertical scroll by keyboard**: `j` and `k` scrolling the focused section's
  content. Both keys are unbound until then.
- **Configurable fade distance** (fixed at twice the spine width for now).
- **Reordering, adding and closing sections.**
- **Vertical decks** and **right-to-left** layouts.
- **Content-driven size changes** after the initial width (a section asking to
  grow).
- **Persisting** widths, pinned state and scroll position.
