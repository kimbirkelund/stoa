# Reference

The reference is the doc comments in the platform's source, which your editor
also shows from the installed package. The API reports list the same exports
without the comments, one page per entry: use a report to see what there is, and
the source to read what it does.

| Import from                 | For                                               | API report                                     | Source                                                                                                         |
| --------------------------- | ------------------------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `@stoa/plugin-api/backend`  | The backend                                       | [backend](../../platform/api/backend.api.md)   | [`plugin.ts`](../../platform/src/backend/plugin.ts)                                                            |
| `@stoa/plugin-api/frontend` | The frontend, section types and content           | [frontend](../../platform/api/frontend.api.md) | [`plugin.ts`](../../platform/src/frontend/plugin.ts), [`sections.ts`](../../platform/src/frontend/sections.ts) |
| `@stoa/plugin-api/react`    | Section content made with React                   | [react](../../platform/api/react.api.md)       | [`index.tsx`](../../platform/src/react/index.tsx)                                                              |
| `@stoa/plugin-api/shared`   | Client ids, what messages carry, and the manifest | [shared](../../platform/api/shared.api.md)     | [`plugin.ts`](../../platform/src/shared/plugin.ts), [`manifest.ts`](../../platform/src/shared/manifest.ts)     |
| `@stoa/plugin-api/testing`  | Tests without the app                             | [testing](../../platform/api/testing.api.md)   | [`loopback.ts`](../../platform/src/testing/loopback.ts)                                                        |

The API is what these entries export. Anything else in the source can change
without notice.

Two parts of the package are not code entries, and have no report:

- **Theme tokens**: [`platform/src/theme.css`](../../platform/src/theme.css)
  lists the CSS custom properties with their defaults, each with a line on its
  use. The app applies this file itself, so a plugin uses the tokens without
  importing it.
- **The build command**, `stoa-build-plugin`: the comment at the top of
  [`platform/tools/build-plugin.mjs`](../../platform/tools/build-plugin.mjs)
  gives its arguments and what it writes.

For the rules behind the API, with their requirement ids, see the
[description](../features/plugins/description.md) and the
[requirements](../features/plugins/requirements.md) of the Plugins feature.
