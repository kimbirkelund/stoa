# Section deck — Requirements

Behavioral requirements for the section deck (feature code `SD`). See
[conventions](../../conventions.md) for the ID scheme and [foundations](../../_index.md#foundations)
for `C-*`/`X-*`. Terms (natural position, stack position, stack size, spine, collapsed) are defined
in [description](description.md).

## Layout

- **RSD-1 (ubiquitous) — Sections side by side.** The section deck shall lay its sections out left
  to right in the given order, each at its own width, in a horizontally scrollable row, such that
  at the start of the scroll range no section overlaps another.
- **RSD-2 (state) — Later sections cover earlier ones.** While the deck is scrolled so that a
  section's natural position lies left of its rest offset, the section deck shall hold that
  section at its rest offset and draw every later section above it.
- **RSD-3 (state) — Spine.** While an unpinned section is covered, meaning its visible width is
  less than its width, and that width is at most the spine width plus the fade distance, the section deck shall show that section's spine, carrying its title and
  icon on its colour, at an opacity rising linearly from 0 at that width to 1 at the spine width;
  otherwise it shall hide the spine.
- **RSD-4 (ubiquitous) — Fully visible and centred before covered.** The section deck shall bring
  each section to rest fully visible and as near to centred in the deck's full width as the pinned
  sections before it allow, before the next section covers it: the section's rest offset shall be
  the least of three values: the larger of the wall and the centred position; the fit; and the
  limit. The centred position is half of the deck width less the section width, at least 0. The fit
  is the deck width less the section width, at least 0. The wall is the right edge, at rest, of the
  nearest pinned section before it, or 0 when there is none. The limit is the previous section's
  rest offset plus its stack size, or 0 for the first section.
- **RSD-5 (state) — Collapsed sections move left keeping their stack size.** While a section lies
  closer to the previous stack entry than that entry's stack size, the section deck shall push that
  entry left, keeping its stack size, and so on down the stack to the nearest pinned section, out
  over the deck's left edge or under that pinned section.

## Pinning

- **RSD-6 (state) — Pinned sections are not covered.** While a section is pinned, the section deck
  shall not cover it, show no spine for it and paint it above the sections that slide under it, and
  shall move it out left over the deck's left edge only when a later section could not otherwise be
  fully visible in the deck.
- **RSD-7 (complex) — Pin toggle.** Where `onPinChange` is given, the section deck shall show a pin
  toggle in each section's header reflecting its pinned state, and when the user activates it,
  shall report the section's id and the opposite state through `onPinChange`.

## Resizing

- **RSD-8 (complex) — Resize.** Where `onResize` is given, the section deck shall show a resize
  handle on each section's right edge, and when the user drags it, or presses `ArrowLeft`,
  `ArrowRight`, `Home` or `End` while it has focus, shall report the section's id and the new width,
  clamped to the section's minimum and maximum width, through `onResize`; a width equal to the
  current one shall not be reported.

## Navigation

- **RSD-9 (event) — Reveal from spine.** When the user activates a spine, the section deck shall
  scroll to the offset at which that section rests, clamped to the scroll range, and move focus to the deck.
- **RSD-10 (state) — Collapsed content is inert.** While a section is collapsed, the section deck
  shall keep its body and resize handle out of the focus order and closed to pointer input; its spine remains operable.
- **RSD-14 (complex) — Keyboard scroll.** While the deck itself is the target of a key press, when
  the key resolves to `scrollLeft` or `scrollRight`, the section deck shall scroll smoothly in that
  direction within its scroll range and consume the key, also at the end of the range. The scroll
  shall cover at least 40px, also when the key is released sooner (unless RSD-17 ends it first), and
  shall continue while the key is held until the key is released. A repeat of a held key shall be
  consumed and neither restart nor step the scroll. A key is identified by the physical key, so a
  modifier or Caps Lock changing the character it yields does not change which key is held. Whatever
  the key, the section deck shall leave unhandled a key pressed with any other target.
- **RSD-15 (ubiquitous) — Configurable keymap.** The section deck shall resolve both scroll
  commands through a keymap merged over the default keymap per command, such that a supplied
  command replaces its default chords, an empty binding disables the command, and a key with no
  command is left unhandled and not prevented.

- **RSD-16 (complex) — Latest key wins.** While a keyboard scroll is under way, when the user
  presses the other scroll key, the section deck shall scroll in that direction instead. When the
  user releases the key that drives the scroll while another scroll key is still held, the section
  deck shall afterwards scroll in the direction of the most recently pressed key still held. The
  release of any other key shall not affect the scroll.
- **RSD-17 (complex) — Keyboard scroll stops.** While a keyboard scroll is under way, when the deck
  loses focus or the scroll reaches the end of the scroll range in its direction, the section deck
  shall stop it at once, whatever keys are held.

## Theming and boundaries

- **RSD-11 (ubiquitous) — Theming through custom properties.** The section deck shall take its
  colours and spine width from the documented custom properties, each colour defaulting to a shared
  theme token (X-3), and a section's `color` and `onColor` shall override the section colours for
  that section.
- **RSD-12 (ubiquitous) — Accessible structure.** The section deck shall expose itself as a named
  group, each section as a region named by its title, each spine and pin toggle as a named button,
  and each resize handle as a named separator carrying its current, minimum and maximum width.
- **RSD-13 (ubiquitous) — Electron-free and controlled.** The section deck shall hold no section,
  width or pinned state of its own, shall report every change through a callback, and shall not
  access Electron or IPC.

## Open seeds (not yet specified)

- **Configurable keymap** for revealing, pinning and resizing (see the
  [Tab control](../tab-control/description.md) keymap model).
- **Configurable fade distance** (fixed at twice the spine width for now).
- **Reordering, adding and closing sections.**
- **Vertical decks** and **right-to-left** layouts.
- **Content-driven size changes** after the initial width (a section asking to grow).
- **Persisting** widths, pinned state and scroll position.
