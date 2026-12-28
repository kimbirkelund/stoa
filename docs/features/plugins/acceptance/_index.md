# Plugins — Acceptance

The rules live in pure modules, owned by the **unit** tier. What needs a page to observe, attaching
content to an element, is owned by the **component** tier. The **system** tier proves loading a
plugin with `plugin-loading.feature`, and the plugin bridge also through the
[terminal](../../terminal/acceptance/_index.md), the built-in plugin with both halves (see
[testing](../../../testing.md)).

| Requirement | Owning tier  | Where                                                                                                                                                                                                                   |
| ----------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RPL-1       | Unit         | `platform/src/shared/manifest.test.ts`                                                                                                                                                                                  |
| RPL-2       | Unit         | `platform/src/shared/manifest.test.ts`; built-ins in `src/shared/builtinPlugin.test.ts`                                                                                                                                 |
| RPL-3       | Unit         | `src/main/pluginRouter.test.ts`, `src/main/pluginLoader.test.ts`, `src/renderer/src/builtinPlugins.test.ts`                                                                                                             |
| RPL-5       | Unit         | `src/renderer/src/builtinPlugins.test.ts`                                                                                                                                                                               |
| RPL-6       | Component    | `Workbench.stories.tsx`                                                                                                                                                                                                 |
| RPL-7       | Component    | `Workbench.stories.tsx`                                                                                                                                                                                                 |
| RPL-8       | Component    | `Workbench.stories.tsx`; the rule in `src/renderer/src/sections/sectionTypes.test.ts`; the React helper in `reactContent.stories.tsx`                                                                                   |
| RPL-9       | Component    | `Workbench.stories.tsx`; the rule in `src/renderer/src/sections/sectionTypes.test.ts`; the React helper in `reactContent.stories.tsx`                                                                                   |
| RPL-10      | Component    | `reactContent.stories.tsx`                                                                                                                                                                                              |
| RPL-11      | Unit         | `src/renderer/src/plugins/pluginChannel.test.ts` (bound to one id), `src/preload/pluginEvents.test.ts` (own events only), `src/renderer/src/builtinPlugins.test.ts`                                                     |
| RPL-12      | Unit         | `src/main/pluginRouter.test.ts`                                                                                                                                                                                         |
| RPL-13      | Unit         | `src/main/pluginRouter.test.ts`                                                                                                                                                                                         |
| RPL-14      | Unit         | `src/main/pluginRouter.test.ts`; the reply envelope in `src/shared/pluginIpc.test.ts` and `src/renderer/src/plugins/pluginChannel.test.ts`                                                                              |
| RPL-15      | Unit         | `src/main/pluginRouter.test.ts`                                                                                                                                                                                         |
| RPL-16      | Unit         | `src/main/pluginRouter.test.ts`, `src/preload/pluginEvents.test.ts`                                                                                                                                                     |
| RPL-17      | Unit         | `src/main/pluginRouter.test.ts`                                                                                                                                                                                         |
| RPL-18      | Unit         | `src/main/pluginRouter.test.ts`                                                                                                                                                                                         |
| RPL-19      | Unit         | `src/main/pluginRouter.test.ts` (`shutdown`), `src/main/quitHold.test.ts`                                                                                                                                               |
| RPL-20      | Unit         | `src/main/pluginRouter.test.ts` (`shutdown` rejects), `src/main/quitHold.test.ts` (forced end)                                                                                                                          |
| RPL-21      | Unit         | `platform/src/shared/manifest.test.ts`                                                                                                                                                                                  |
| RPL-22      | Unit         | `src/main/pluginRouter.test.ts`                                                                                                                                                                                         |
| RPL-23      | Unit         | `src/shared/builtinPlugin.test.ts` (`checkedHalves`: id differs from the manifest), `src/main/pluginRouter.test.ts` (id in use), `src/main/pluginLoader.test.ts` (main half), `src/renderer/src/builtinPlugins.test.ts` |
| RPL-24      | Unit         | `src/main/pluginRouter.test.ts`                                                                                                                                                                                         |
| RPL-25      | Unit         | `src/main/pluginRouter.test.ts`                                                                                                                                                                                         |
| RPL-26      | Unit         | `platform/src/testing/loopback.test.ts`; a failing transport in `src/main/pluginRouter.test.ts` (`emit`) and `src/renderer/src/plugins/pluginChannel.test.ts` (`invoke`)                                                |
| RPL-28      | Unit         | `src/main/pluginRouter.test.ts`, `platform/src/testing/loopback.test.ts`                                                                                                                                                |
| RPL-29      | Unit         | `src/main/quitHold.test.ts`                                                                                                                                                                                             |
| RPL-30      | Unit         | `src/renderer/src/sections/sectionTypes.test.ts`; what the section shows in `Workbench.stories.tsx`                                                                                                                     |
| RPL-31      | Unit         | `src/main/pluginLoader.test.ts` (same handling of every directory); the shipped and user directories have no test of their own                                                                                          |
| RPL-32      | Unit, System | `src/main/cli.test.ts` (parsing), `src/main/pluginLoader.test.ts` (loading), `plugin-loading.feature`                                                                                                                   |
| RPL-33      | Unit         | `src/main/pluginLoader.test.ts`                                                                                                                                                                                         |
| RPL-34      | Unit         | `src/main/pluginLoader.test.ts`                                                                                                                                                                                         |
| RPL-35      | System       | `plugin-loading.feature`                                                                                                                                                                                                |
| RPL-36      | Unit         | `src/renderer/src/pluginLoader.test.ts`                                                                                                                                                                                 |
| RPL-37      | System       | `plugin-loading.feature` exercises it; the order in `src/main/index.ts` has no test of its own                                                                                                                          |
| RPL-38      | Unit         | the mapping of a URL to a path, beside its module in `src/main/`                                                                                                                                                        |
| RPL-39      | None         | follows from main halves running in the main process                                                                                                                                                                    |
| RPL-40      | Unit         | `src/main/pluginLoader.test.ts`; `plugin-loading.feature`                                                                                                                                                               |
| RPL-41      | Unit         | `src/main/pluginLoader.test.ts`                                                                                                                                                                                         |
| RPL-42      | Unit         | `src/main/pluginLoader.test.ts`                                                                                                                                                                                         |
| RPL-43      | Unit         | `src/main/pluginLoader.test.ts`                                                                                                                                                                                         |
| RPL-44      | Unit         | `src/main/pluginLoader.test.ts`                                                                                                                                                                                         |
| RPL-45      | Unit         | `src/renderer/src/pluginLoader.test.ts`                                                                                                                                                                                 |
| RPL-46      | Unit         | `src/main/pluginLoader.test.ts`                                                                                                                                                                                         |
| RPL-47      | Unit         | `src/main/pluginLoader.test.ts`                                                                                                                                                                                         |

## System tier

These scenarios run the real app, preload and IPC.

| Scenarios                  | What they exercise                                                                  |
| -------------------------- | ----------------------------------------------------------------------------------- |
| `plugin-loading.feature`   | Loading from a named directory, waiting on its steps (`@wip`) (RPL-32, RPL-40)      |
| `terminal-section.feature` | A built-in plugin's section type and channel (RPL-5, RPL-11)                        |
| `pty-session.feature`      | Requests, messages and events through `window.stoa.plugins` (RPL-14 to RPL-16)      |
| `pty-session.feature`      | A closed window reported to the main half, and quit after shutdown (RPL-18, RPL-19) |

The unit tier proves the rules, including how the quit is held and forced. Of the wiring to Electron
in `src/main/index.ts` and `src/preload/index.ts`, these have no test of their own: ending the process
when a shutdown fails (RPL-20), telling plugins that every window is gone before `shutdown` is called
(RPL-19), and opening no window while quitting (RPL-29). That the real IPC refuses a value that cannot
be cloned (RPL-26) is not tested either.
