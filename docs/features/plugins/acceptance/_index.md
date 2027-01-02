# Plugins — Acceptance

The rules live in pure modules, owned by the **unit** tier. What needs a page to
observe, attaching content to an element, is owned by the **component** tier.
The **system** tier proves loading a plugin with `plugin-loading.feature`, and
the plugin bridge also through the
[terminal](../../terminal/acceptance/_index.md), the built-in plugin with a
backend and a frontend (see [testing](../../../testing.md)). The `Example` test
kind, outside the tiers, proves that the
[example project](../../../../examples/hello-plugin/) builds against the packed
package alone and loads (see [the example plugin](#the-example-plugin)).

| Requirement | Owning tier            | Where                                                                                                                                                                       |
| ----------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RPL-1       | Unit                   | `platform/src/shared/manifest.test.ts`                                                                                                                                      |
| RPL-2       | Unit                   | `platform/src/shared/manifest.test.ts`                                                                                                                                      |
| RPL-3       | Unit                   | `src/backend/pluginRouter.test.ts`, `src/backend/pluginLoader.test.ts`, `src/frontend/src/pluginLoader.test.ts`                                                             |
| RPL-5       | Unit                   | `src/frontend/src/pluginLoader.test.ts`                                                                                                                                     |
| RPL-6       | Component              | `Workbench.stories.tsx`                                                                                                                                                     |
| RPL-7       | Component              | `Workbench.stories.tsx`                                                                                                                                                     |
| RPL-8       | Component              | `Workbench.stories.tsx`; the rule in `src/frontend/src/sections/sectionTypes.test.ts`; the React helper in `reactContent.stories.tsx`                                       |
| RPL-9       | Component              | `Workbench.stories.tsx`; the rule in `src/frontend/src/sections/sectionTypes.test.ts`; the React helper in `reactContent.stories.tsx`                                       |
| RPL-10      | Component              | `reactContent.stories.tsx`                                                                                                                                                  |
| RPL-11      | Unit                   | `src/frontend/src/plugins/pluginChannel.test.ts` (bound to one id), `src/preload/pluginEvents.test.ts` (own events only), `src/frontend/src/pluginLoader.test.ts`           |
| RPL-12      | Unit                   | `src/backend/pluginRouter.test.ts`                                                                                                                                          |
| RPL-13      | Unit                   | `src/backend/pluginRouter.test.ts`                                                                                                                                          |
| RPL-14      | Unit                   | `src/backend/pluginRouter.test.ts`; the reply envelope in `src/shared/pluginIpc.test.ts` and `src/frontend/src/plugins/pluginChannel.test.ts`                               |
| RPL-15      | Unit                   | `src/backend/pluginRouter.test.ts`                                                                                                                                          |
| RPL-16      | Unit                   | `src/backend/pluginRouter.test.ts`, `src/preload/pluginEvents.test.ts`                                                                                                      |
| RPL-17      | Unit                   | `src/backend/pluginRouter.test.ts`                                                                                                                                          |
| RPL-18      | Unit                   | `src/backend/pluginRouter.test.ts`                                                                                                                                          |
| RPL-19      | Unit                   | `src/backend/pluginRouter.test.ts` (`shutdown`), `src/backend/quitHold.test.ts`                                                                                             |
| RPL-20      | Unit                   | `src/backend/pluginRouter.test.ts` (`shutdown` rejects), `src/backend/quitHold.test.ts` (forced end)                                                                        |
| RPL-21      | Unit                   | `platform/src/shared/manifest.test.ts`                                                                                                                                      |
| RPL-22      | Unit                   | `src/backend/pluginRouter.test.ts`                                                                                                                                          |
| RPL-23      | Unit                   | `src/backend/pluginRouter.test.ts` (id in use), `src/backend/pluginLoader.test.ts` (backend), `src/frontend/src/pluginLoader.test.ts`                                       |
| RPL-24      | Unit                   | `src/backend/pluginRouter.test.ts`                                                                                                                                          |
| RPL-25      | Unit                   | `src/backend/pluginRouter.test.ts`                                                                                                                                          |
| RPL-26      | Unit                   | `platform/src/testing/loopback.test.ts`; a failing transport in `src/backend/pluginRouter.test.ts` (`emit`) and `src/frontend/src/plugins/pluginChannel.test.ts` (`invoke`) |
| RPL-28      | Unit                   | `src/backend/pluginRouter.test.ts`, `platform/src/testing/loopback.test.ts`                                                                                                 |
| RPL-29      | Unit                   | `src/backend/quitHold.test.ts`                                                                                                                                              |
| RPL-30      | Unit                   | `src/frontend/src/sections/sectionTypes.test.ts`; what the section shows in `Workbench.stories.tsx`                                                                         |
| RPL-31      | Unit, Packaged         | `src/backend/pluginLoader.test.ts` (same handling of every directory); `tests/packaged/` (the shipped directory); the user directory has no test of its own                 |
| RPL-32      | Unit, System           | `src/backend/cli.test.ts` (parsing), `src/backend/pluginLoader.test.ts` (loading), `plugin-loading.feature`                                                                 |
| RPL-33      | Unit                   | `src/backend/pluginLoader.test.ts`                                                                                                                                          |
| RPL-34      | Unit                   | `src/backend/pluginLoader.test.ts`                                                                                                                                          |
| RPL-35      | System                 | `plugin-loading.feature`                                                                                                                                                    |
| RPL-36      | Unit, System           | `src/frontend/src/pluginLoader.test.ts`, `plugin-loading.feature`                                                                                                           |
| RPL-37      | System                 | `plugin-loading.feature` exercises it; the order in `src/backend/index.ts` has no test of its own                                                                           |
| RPL-38      | Unit, System           | `src/backend/pluginFiles.test.ts`, `plugin-loading.feature`                                                                                                                 |
| RPL-39      | None                   | follows from plugins' backends running in the app's backend process                                                                                                         |
| RPL-40      | Unit, System           | `src/backend/pluginLoader.test.ts`; `plugin-loading.feature`                                                                                                                |
| RPL-42      | Unit                   | `src/backend/pluginLoader.test.ts`                                                                                                                                          |
| RPL-43      | Unit                   | `src/backend/pluginLoader.test.ts`                                                                                                                                          |
| RPL-44      | Unit                   | `src/backend/pluginLoader.test.ts`                                                                                                                                          |
| RPL-45      | Unit                   | `src/frontend/src/pluginLoader.test.ts`                                                                                                                                     |
| RPL-46      | Unit                   | `src/backend/pluginLoader.test.ts`                                                                                                                                          |
| RPL-47      | Unit                   | `src/backend/pluginLoader.test.ts`                                                                                                                                          |
| RPL-48      | Unit                   | `src/frontend/src/pluginLoader.test.ts`                                                                                                                                     |
| RPL-49      | Unit                   | `src/frontend/src/pluginLoader.test.ts`                                                                                                                                     |
| RPL-50      | Unit                   | `src/frontend/src/pluginLoader.test.ts`                                                                                                                                     |
| RPL-51      | Unit                   | `platform/src/shared/manifest.test.ts`                                                                                                                                      |
| RPL-52      | Unit                   | `platform/src/shared/manifest.test.ts`                                                                                                                                      |
| RPL-53      | Unit                   | `src/backend/pluginLoader.test.ts` (skipped and logged); the message in `platform/src/shared/manifest.test.ts`                                                              |
| RPL-54      | Unit                   | `platform/src/shared/manifest.test.ts`                                                                                                                                      |
| RPL-55      | Unit                   | `platform/tools/build-plugin.test.mjs`                                                                                                                                      |
| RPL-56      | Example                | `tests/example/`                                                                                                                                                            |
| RPL-57      | Unit                   | `src/frontend/src/pluginLoader.test.ts`                                                                                                                                     |
| RPL-58      | Unit                   | `src/backend/processEnvironment.test.ts`; wiring in `src/backend/pluginRouter.test.ts`; in a real shell in `terminal-section.feature`                                       |
| RPL-59      | Unit                   | `src/backend/processEnvironment.test.ts`; read at each call in `src/backend/pluginRouter.test.ts`                                                                           |
| RPL-60      | Unit, System, Packaged | `src/backend/processEnvironment.test.ts`; `terminal-section.feature`, in development; `the packaged app runs a command in a terminal section` in `tests/packaged/`          |
| RPL-61      | System                 | `process-environment.feature`                                                                                                                                               |

## System tier

These scenarios run the real app, preload and IPC.

| Scenarios                     | What they exercise                                                                                                                                                                             |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `plugin-loading.feature`      | A third party's plugin, built by the build command and loaded from a named directory: its section, stylesheet, request and event; an invalid one is skipped (RPL-32, RPL-35 to RPL-38, RPL-40) |
| `process-environment.feature` | An app started with the values of another Stoa does not keep them (RPL-61)                                                                                                                     |
| `terminal-section.feature`    | A built-in plugin's section type and channel (RPL-5, RPL-11)                                                                                                                                   |
| `pty-session.feature`         | Requests, messages and events through `window.stoa.plugins` (RPL-14 to RPL-16)                                                                                                                 |
| `pty-session.feature`         | A closed window reported to the backend, and quit after shutdown (RPL-18, RPL-19)                                                                                                              |

The unit tier proves the rules, including how the quit is held and forced. Of
the wiring to Electron in `src/backend/index.ts` and `src/preload/index.ts`,
these have no test of their own: ending the process when a shutdown fails
(RPL-20), telling plugins that every window is gone before `shutdown` is called
(RPL-19), and opening no window while quitting (RPL-29). That the real IPC
refuses a value that cannot be cloned (RPL-26) is not tested either.

## The example plugin

`./build.ps1 -DoTest -Kinds Example` (see
[testing](../../../testing.md#the-example-plugin)) builds a copy of
`examples/hello-plugin/` outside the repository against the packed
`@stoa/plugin-api` and runs the app on it. It owns RPL-56, and also exercises:

| Requirement | What the example shows                                   |
| ----------- | -------------------------------------------------------- |
| RPL-5       | Its section type is offered                              |
| RPL-14      | Its request is answered                                  |
| RPL-16      | Its event reaches the section                            |
| RPL-32      | It is loaded from a directory named by `--plugin-dir`    |
| RPL-35      | It is loaded from the files that the build command wrote |
| RPL-36      | Its stylesheet is applied                                |

These keep the owning tier in the table above. The system tier's proof of
loading stays the fixture plugin of `plugin-loading.feature`, which needs no
network.
