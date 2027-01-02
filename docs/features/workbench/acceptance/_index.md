# Workbench — Acceptance

State rules are owned by the **unit** tier, interactions by the **component**
tier, and being shown in an open workspace by the **system** tier (see
[testing](../../../testing.md)).

| Requirement | Owning tier | Where                                                                                                                                                                                                                                                               |
| ----------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RWB-1       | System      | `workbench.feature`                                                                                                                                                                                                                                                 |
| RWB-2       | Unit        | `src/shared/layoutTypes/tabs.test.ts`; wiring in `Workbench.stories.tsx`                                                                                                                                                                                            |
| RWB-3       | Unit        | `src/shared/layoutTypes/tabs.test.ts`; wiring in `Workbench.stories.tsx`                                                                                                                                                                                            |
| RWB-4       | Component   | `Workbench.stories.tsx`                                                                                                                                                                                                                                             |
| RWB-5       | Unit        | `src/shared/layoutTypes/tabs.test.ts`                                                                                                                                                                                                                               |
| RWB-6       | Unit        | `src/shared/layoutTypes/tabs.test.ts`; wiring in `Workbench.stories.tsx`                                                                                                                                                                                            |
| RWB-7       | Unit        | `src/shared/layoutTypes/sections.test.ts`; wiring in `Workbench.stories.tsx`                                                                                                                                                                                        |
| RWB-8       | Component   | `Workbench.stories.tsx`                                                                                                                                                                                                                                             |
| RWB-9       | Unit        | `src/shared/layoutTypes/sections.test.ts`; focus in `Workbench.stories.tsx`                                                                                                                                                                                         |
| RWB-10      | Unit        | `src/shared/layoutTypes/sections.test.ts`; button in `Workbench.stories.tsx`                                                                                                                                                                                        |
| RWB-11      | Unit        | `src/shared/layout.test.ts` (the initial layout)                                                                                                                                                                                                                    |
| RWB-12      | Component   | `Workbench.stories.tsx`; on opening a workspace in `workbench.feature`                                                                                                                                                                                              |
| RWB-13      | Unit        | `src/shared/layout.test.ts`                                                                                                                                                                                                                                         |
| RWB-14      | Component   | `Workbench.stories.tsx`                                                                                                                                                                                                                                             |
| RWB-15      | Component   | `Workbench.stories.tsx`                                                                                                                                                                                                                                             |
| RWB-16      | Component   | `Workbench.stories.tsx`                                                                                                                                                                                                                                             |
| RWB-17      | Component   | `Workbench.stories.tsx`                                                                                                                                                                                                                                             |
| RWB-18      | Unit        | `src/shared/layout.test.ts`; disposing in `Workbench.stories.tsx`                                                                                                                                                                                                   |
| RWB-19      | Component   | `Workbench.stories.tsx`                                                                                                                                                                                                                                             |
| RWB-20      | Unit        | `src/shared/layout.test.ts`                                                                                                                                                                                                                                         |
| RWB-21      | Unit        | `src/shared/layoutTypes/tabs.test.ts`, `src/shared/layoutTypes/sections.test.ts`                                                                                                                                                                                    |
| RWB-22      | System      | `layout-reload.feature`; one layout for several windows in `src/backend/layout.test.ts`                                                                                                                                                                             |
| RWB-23      | Unit        | `src/shared/layout.test.ts`                                                                                                                                                                                                                                         |
| RWB-24      | Unit        | `src/shared/layoutTypes/tabs.test.ts`, `src/shared/layoutTypes/sections.test.ts`                                                                                                                                                                                    |
| RWB-25      | Unit        | `src/shared/layout.test.ts`                                                                                                                                                                                                                                         |
| RWB-26      | Unit        | `src/shared/layout.test.ts`; a child that is not one in the tests of the layout types                                                                                                                                                                               |
| RWB-27      | Unit        | `src/shared/layout.test.ts` (`reconcile`); the mirror in `src/frontend/src/layout/useLayout.test.ts`; in the deck in `Workbench.stories.tsx` (`ShowsOwnOperationsAtOnce`); after a reload in `layout-reload.feature`; acknowledging in `src/backend/layout.test.ts` |
| RWB-28      | Component   | `Workbench.stories.tsx`; the rule in `src/shared/layout.test.ts` (`reconcile`); telling every window in `src/backend/layout.test.ts`                                                                                                                                |
| RWB-29      | System      | `layout-reload.feature`                                                                                                                                                                                                                                             |
| RWB-30      | Component   | `Workbench.stories.tsx`; the rule in `src/frontend/src/layout/shownLayout.test.ts`                                                                                                                                                                                  |
| RWB-31      | Component   | `Workbench.stories.tsx`; the rule in `src/frontend/src/layout/shownLayout.test.ts`                                                                                                                                                                                  |
| RWB-32      | Unit        | `src/shared/layoutTypes/tabs.test.ts`, `src/shared/layoutTypes/sections.test.ts`                                                                                                                                                                                    |
| RWB-33      | Unit        | `src/shared/layout.test.ts`, `src/backend/layout.test.ts`; through the endpoint in [Commands](../../commands/acceptance/_index.md)                                                                                                                                  |

In `Workbench.stories.tsx` the rules for section content (RWB-14 to RWB-19) are
proven on section types made for the stories, which record what happens to their
content; no plugin with a backend is involved. `ContentTakesKeys` shows that the
tab control and the section deck leave an input in the content its keys, except
the one that leaves it (RSD-31). What a terminal does with all this is owned by
[terminal acceptance](../../terminal/acceptance/_index.md).

## Scenarios

The `.feature` files are the executable acceptance tests (see
[testing](../../../testing.md)); their steps are in `tests/acceptance/steps/`.

| Scenario                                         | Validates              | Status        |
| ------------------------------------------------ | ---------------------- | ------------- |
| The workbench fills an open workspace            | RWB-1, RWB-9, RWB-12   | ✅ Executable |
| The layout survives a reload of the window       | RWB-22, RWB-29, RWB-12 | ✅ Executable |
| The selected tab survives a reload of the window | RWB-29                 | ✅ Executable |
| Operations after a reload show at once           | RWB-27, RWB-28         | ✅ Executable |
