# Theming and styles

The app's look is a set of CSS custom properties, the **theme tokens**. A theme
gives them other values (X-3 in the
[cross-cutting requirements](../cross-cutting.md)). Styles that use the tokens
follow every theme without knowing about it.

Themes cannot be chosen in the app yet, so today your plugin runs with the
default values only. Use the tokens all the same.

## Use the tokens

From
[`examples/hello-plugin/src/renderer/hello.css`](../../examples/hello-plugin/src/renderer/hello.css):

```css
/* Every plugin's styles apply to the whole window, so prefix the class names. */
.hello-section {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-4);
  color: var(--color-text);
}
```

[`theme.css`](../../platform/src/theme.css) lists the tokens with the use of
each. The app has already applied it, so do not import it.

Content inherits the text colour and the font from its section. Buttons and
input fields do not inherit the font by themselves; give them `font: inherit`.

Import your stylesheet in the renderer half, as in `import './hello.css'`. The
build collects what is imported into one file, and the app applies it before it
activates the renderer half (RPL-36).

## Prefix your class names

That file is linked into the page as it is. Nothing limits it to your sections:
it applies to the app and to the other plugins, and theirs apply to you.

- Begin every class name with your plugin's name, as in `.hello-section` and
  `.terminal-section__bar`. Do the same for the names of keyframes and of your
  own custom properties.
- Do not style bare elements, such as `button`, or `body`. Write
  `.hello-section button` instead.
- Do not set the app's own tokens under `:root`. That changes the whole app.
- Check the stylesheets of the packages you import for the same things.

The styles stay in the page as long as it is open, also while none of your
sections is shown.

## Tokens of your own

When the shared tokens are not enough, add your own, with their defaults under
`:root`. A theme can then set them too. From
[`plugins/terminal/src/renderer/terminal-theme.css`](../../plugins/terminal/src/renderer/terminal-theme.css),
which has more of them:

```css
:root {
  --color-terminal-background: #ffffff;
  --color-terminal-foreground: #1a1d21;
  --color-terminal-cursor: #2d6cdf;
  --color-terminal-selection: #b7d0f7;
```

A theme that does not know your plugin leaves these at their defaults. Where a
shared token would do, use that instead, or your colours can clash with the
rest.

## Read colours in script

A canvas, or a library that draws by itself, needs the values in script. Read
them from an element of your content that is in the page. From
[`plugins/terminal/src/renderer/theme.ts`](../../plugins/terminal/src/renderer/theme.ts),
which goes on with the other colours:

```ts
export function readTerminalTheme(element: HTMLElement): ITheme {
  const style = getComputedStyle(element)
  const token = (name: string): string => style.getPropertyValue(`--color-terminal-${name}`).trim()
  return {
    background: token('background'),
    foreground: token('foreground'),
```

- An element that is not in the page has no computed values: you get empty
  strings.
- You get the value as the theme wrote it, in any form CSS allows for a colour,
  not always `#rrggbb`.
- **Nothing tells you that the theme has changed.** That is an
  [open seed](../cross-cutting.md#open-seeds-not-yet-specified). Read the
  colours again each time your content is shown, as the terminal does (RTM-26),
  and accept that they can be out of date until then. Styles in CSS do not have
  this problem.

With React, being shown is not something a component is told. The terminal finds
out with a `ResizeObserver` on its view, which also reports when an element
leaves the page and comes back; see
[`TerminalSection.tsx`](../../plugins/terminal/src/renderer/TerminalSection.tsx).
