# Host rules for content

Content shares the window with the app. These are the rules it has to follow so that
the keyboard, the tabs and the theme keep working around it.

## Have something to enter

The user moves between sections with the keyboard, and enters the content of one with
the key `i`. Focus then goes to the first element in the tab order of your content
(RSD-30). If there is none, nothing happens, and the content cannot be reached this
way.

So have at least one element that can take focus with Tab, such as an `<input>` or
an enabled `<button>`, or give the element that handles keys `tabindex="0"`.
Elements that are disabled, hidden or inert, or that have `tabindex="-1"`, do not
count. Neither does an element that Tab reaches only because it scrolls: give it
`tabindex="0"` too, so that the user can enter it and scroll it with the keyboard.

Put what the user wants first at the start of the tab order.

A "Remove section" button counts. In the terminal it comes before the screen, so it
is what `i` focuses, and Tab leads on to the screen.

## Do without the leave key

Escape leaves the content, and focus goes back to its section. The host takes the key
before your content sees it (RSD-31), so `keydown` for Escape never arrives. Do not
make it the only way to close a menu or a dialog; give that a button or another key
too.

- While an input method is composing text, Escape stays with your content.
- Escape together with a modifier, such as Shift+Escape, does reach it.
- Every other key pressed in your content is left to it.

Escape is the default of a configurable command, `leaveContent`, but the app offers
no way yet to choose another key.

## Leave `data-normal-mode` alone

Do not put the attribute `data-normal-mode` on an element. It is the host's mark for
elements on which keys are commands for the tabs, so the tab control would take keys
that are pressed on yours (RTC-5). This matters most for an element that takes text.
The terminal's
[`TerminalSection.tsx`](../../plugins/terminal/src/renderer/TerminalSection.tsx) has
a comment where it would hurt.

## Draw your own Remove action

The host draws none; see
[Let the user remove the section](section-content.md#let-the-user-remove-the-section)
(RPL-6).

## Show your own title

The header of a section says "Section" and a number, and content cannot change that:
titles are an
[open seed](../features/plugins/requirements.md#open-seeds-not-yet-specified). If the
user must be able to tell sections apart, show what this one is about inside the
content. The terminal has a bar with the command it runs.

## Take colours from the theme

Use the theme's CSS custom properties instead of fixed colours (X-3), and do not try
to find out which theme is active: no attribute, class or event tells you. See
[Theming and styles](theming.md).

## Keep your styles to yourself

A plugin's stylesheet applies to the whole window (RPL-36), not only to its sections.
See [Prefix your class names](theming.md#prefix-your-class-names).
