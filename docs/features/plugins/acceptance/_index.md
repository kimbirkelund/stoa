# Plugins — Acceptance

There are **no system-tier scenarios** and no `.feature` file: no built-in plugin has a main half yet,
so nothing in the app exercises the channel end to end. The rules live in pure modules, owned by the
**unit** tier. What needs a page to observe, attaching content to an element, is owned by the
**component** tier (see [testing](../../../testing.md)).

| Requirement | Owning tier | Where                                                                                                                                                                      |
| ----------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RPL-1       | Unit        | `platform/src/shared/manifest.test.ts`                                                                                                                                     |
| RPL-2       | Unit        | `platform/src/shared/manifest.test.ts`; built-ins in `src/shared/builtinPlugin.test.ts`                                                                                    |
| RPL-3       | Unit        | `src/main/pluginRouter.test.ts`, `src/renderer/src/builtinPlugins.test.ts`                                                                                                 |
| RPL-4       | Unit        | `src/renderer/src/builtinPlugins.test.ts`                                                                                                                                  |
| RPL-5       | Unit        | `src/renderer/src/builtinPlugins.test.ts`                                                                                                                                  |
| RPL-6       | Component   | `Workbench.stories.tsx`                                                                                                                                                    |
| RPL-7       | Component   | `Workbench.stories.tsx`                                                                                                                                                    |
| RPL-8       | Component   | `Workbench.stories.tsx`; the rule in `src/renderer/src/sections/sectionTypes.test.ts`; the React helper in `reactContent.stories.tsx`                                      |
| RPL-9       | Component   | `Workbench.stories.tsx`; the rule in `src/renderer/src/sections/sectionTypes.test.ts`; the React helper in `reactContent.stories.tsx`                                      |
| RPL-10      | Component   | `reactContent.stories.tsx`                                                                                                                                                 |
| RPL-11      | Unit        | `src/renderer/src/plugins/pluginChannel.test.ts` (bound to one id), `src/preload/pluginEvents.test.ts` (own events only), `src/renderer/src/builtinPlugins.test.ts`        |
| RPL-12      | Unit        | `src/main/pluginRouter.test.ts`                                                                                                                                            |
| RPL-13      | Unit        | `src/main/pluginRouter.test.ts`                                                                                                                                            |
| RPL-14      | Unit        | `src/main/pluginRouter.test.ts`; the reply envelope in `src/shared/pluginIpc.test.ts` and `src/renderer/src/plugins/pluginChannel.test.ts`                                 |
| RPL-15      | Unit        | `src/main/pluginRouter.test.ts`                                                                                                                                            |
| RPL-16      | Unit        | `src/main/pluginRouter.test.ts`, `src/preload/pluginEvents.test.ts`                                                                                                        |
| RPL-17      | Unit        | `src/main/pluginRouter.test.ts`                                                                                                                                            |
| RPL-18      | Unit        | `src/main/pluginRouter.test.ts`                                                                                                                                            |
| RPL-19      | Unit        | `src/main/pluginRouter.test.ts` (`shutdown`), `src/main/quitHold.test.ts`                                                                                                  |
| RPL-20      | Unit        | `src/main/pluginRouter.test.ts` (`shutdown` rejects), `src/main/quitHold.test.ts` (forced end)                                                                             |
| RPL-21      | Unit        | `platform/src/shared/manifest.test.ts`                                                                                                                                     |
| RPL-22      | Unit        | `src/main/pluginRouter.test.ts`                                                                                                                                            |
| RPL-23      | Unit        | `src/shared/builtinPlugin.test.ts` (`checkedHalves`: id differs from the manifest), `src/main/pluginRouter.test.ts` (id in use), `src/renderer/src/builtinPlugins.test.ts` |
| RPL-24      | Unit        | `src/main/pluginRouter.test.ts`                                                                                                                                            |
| RPL-25      | Unit        | `src/main/pluginRouter.test.ts`                                                                                                                                            |
| RPL-26      | Unit        | `platform/src/testing/loopback.test.ts`; a failing transport in `src/main/pluginRouter.test.ts` (`emit`) and `src/renderer/src/plugins/pluginChannel.test.ts` (`invoke`)   |
| RPL-27      | Unit        | `src/main/pluginRouter.test.ts`, `src/renderer/src/builtinPlugins.test.ts`                                                                                                 |
| RPL-28      | Unit        | `src/main/pluginRouter.test.ts`, `platform/src/testing/loopback.test.ts`                                                                                                   |
| RPL-29      | Unit        | `src/main/quitHold.test.ts`                                                                                                                                                |
| RPL-30      | Unit        | `src/renderer/src/sections/sectionTypes.test.ts`; what the section shows in `Workbench.stories.tsx`                                                                        |

The unit tier proves the rules, including how the quit is held and forced. What has no test of its own
is the wiring to Electron in `src/main/index.ts` and `src/preload/index.ts`: the IPC channels, the
events of a window's web contents and of `will-quit`, telling plugins that every window is gone
before `shutdown` is called (RPL-19), and opening no window while quitting (RPL-29). Cloning by the
real IPC (RPL-26) is not tested either.
