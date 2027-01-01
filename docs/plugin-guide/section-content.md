# Section content

A renderer half contributes **section types**. For each section the user adds,
the type creates the **content**: what the section shows, and anything behind
it, such as a process. The rules are in
[Content](../features/plugins/description.md#content). This page shows how to
work with them.

## A section type

From
[`examples/hello-plugin/src/renderer/index.tsx`](../../examples/hello-plugin/src/renderer/index.tsx):

```tsx
{
  id: 'hello',
  label: 'hello',
  defaultWidth: 320,
  create: (_sectionId, { remove }) =>
    reactContent(() => <HelloSection channel={channel} onRemove={remove} />)
}
```

- `id` must differ from that of every other plugin's section types (RPL-50), and
  must not be `tabs` or `sections`, which the app reserves (RPL-57).
- `label` follows "Add" on the button that adds a section (RWB-14).
- `defaultWidth` is the width of a new section, in px.
- `minWidth`, which this one leaves out, is the smallest width the user can give
  the section by resizing it. Without it that is 160 px. It does not widen a new
  section, so keep `defaultWidth` at least as large.

Content cannot set or change the width of its section, and is not told when the
user does. To follow the size, use a `ResizeObserver`, as
[`TerminalSection.tsx`](../../plugins/terminal/src/renderer/TerminalSection.tsx)
does.

## The life of content

`create` returns an object with three functions:

| Function            | Called                                                            | What to do                                                   |
| ------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------ |
| `attach(container)` | Each time the section is shown (RPL-7)                            | Put your element in `container`                              |
| `detach()`          | Each time it is no longer shown, such as on a tab switch (RPL-8)  | Take your element out again, and keep it                     |
| `dispose()`         | Once, when the section is gone; content is detached first (RPL-9) | Free everything: timers, listeners, what the main half holds |

Keep in mind that:

- **`create` is called late.** It is called when the section is first shown, not
  when the plugin is activated (RWB-16), so it may start things.
- **`attach` and `detach` come in pairs, any number of times**, and a `detach`
  can follow its `attach` at once. Create your element once and move it in and
  out. What you build anew in `attach` loses its state on every tab switch.
- **A collapsed section is still shown.** Content is not told that its section
  is collapsed or scrolled out of view.
- **`dispose` is not called when the window is closed or its page is reloaded.**
  What the main half holds for the window needs its own clean-up; see
  [When a window goes away](main-half-and-channel.md#when-a-window-goes-away).
- **The section id is not yours to keep.** The same id can come back while
  earlier content for it is still ending. The terminal gives each process a
  random id instead.

`container` is an empty element with the size of the section's content area.
Content that is larger scrolls. To fill the area, give your outermost element
`height: 100%`.

The app denies `window.open` and `target="_blank"` links from a renderer half,
because a process has at most one window
([RWS-15](../features/workspaces/requirements.md#one-window-per-process)).

## With React

`reactContent` from `@stoa/plugin-api/react` makes content from a render
function, as in the sample above. It keeps the tree mounted while the section is
not shown, so its state survives a tab switch, and an effect with no
dependencies that change runs once, not once per showing.

The tree is therefore also mounted at times when it is not in the page, and
elements then have no size. The terminal checks `isConnected` before it
measures.

To free something that lives outside the tree, extend the content. From
[`plugins/terminal/src/renderer/terminalSectionType.tsx`](../../plugins/terminal/src/renderer/terminalSectionType.tsx):

```tsx
create: (_sectionId, { remove }) => {
  const session = new TerminalSession(api, COMMAND)
  const content = reactContent(() => <TerminalSection session={session} onRemove={remove} />)
  return {
    ...content,
    dispose: () => {
      content.dispose()
      session.dispose()
    }
  }
}
```

The session is made in `create` and ended in `dispose`, not in an effect: it
belongs to the section, whether or not that is shown.

## Without React

The three functions work on plain DOM, so any framework will do, or none. Return
an object of the type `SectionContent`, whose doc comments in
[`sections.ts`](../../platform/src/renderer/sections.ts) say what each function
must leave behind.

## Let the user remove the section

A section has no close button of its own. Unless your content offers one, the
user can only get rid of the section by closing the whole tab. So draw a button
that calls the `remove` that `create` was given (RPL-6). In the example,
`create` passes it to the component as `onRemove`, and
[`examples/hello-plugin/src/renderer/index.tsx`](../../examples/hello-plugin/src/renderer/index.tsx)
has the button:

```tsx
<button type="button" onClick={onRemove}>
  Remove section
</button>
```

"Remove section" is what the app's own sections call it. Nothing asks the user
to confirm: `remove` removes the section at once, and its content is disposed.

## When something fails

| What fails                                        | What the user sees                                                                 |
| ------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `create` throws or returns nothing (RPL-30)       | "This section could not be shown:" with the message, and a "Remove section" button |
| The React tree throws while rendering (RPL-10)    | "This section stopped working:" with the message, and nothing else                 |
| `attach` throws                                   | A section that is empty, or as far as `attach` got                                 |
| `create` returns a promise, because it is `async` | An empty section                                                                   |
| `detach` or `dispose` throws                      | Nothing                                                                            |

Each is also logged in the console of the window's DevTools. Failed content is
not created again, and a React tree that failed stays that way until its section
is gone. Only `attach` gets another chance, the next time the section is shown.

So:

- Keep `create` synchronous. Show that something is loading in the content
  itself.
- A React tree that fails takes your "Remove section" button with it. Put an
  error boundary of your own around the parts that can fail, and keep the button
  outside it.
- The React fallback covers rendering and effects only. Catch errors in event
  handlers and promises yourself, as `HelloSection` does with the promise of
  `invoke`.

To test content without the app, see [Testing a plugin](testing.md#the-content).
