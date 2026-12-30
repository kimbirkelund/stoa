# Workbench — Acceptance

State rules are owned by the **unit** tier, interactions by the **component**
tier, and being shown in an open workspace by the **system** tier (see
[testing](../../../testing.md)).

| Requirement | Owning tier | Where                                                                  |
| ----------- | ----------- | ---------------------------------------------------------------------- |
| RWB-1       | System      | `workbench.feature`                                                    |
| RWB-2       | Unit        | `src/shared/workbench.test.ts`; wiring in `Workbench.stories.tsx`      |
| RWB-3       | Unit        | `src/shared/workbench.test.ts`; wiring in `Workbench.stories.tsx`      |
| RWB-4       | Component   | `Workbench.stories.tsx`                                                |
| RWB-5       | Unit        | `src/shared/workbench.test.ts`                                         |
| RWB-6       | Unit        | `src/shared/workbench.test.ts`; wiring in `Workbench.stories.tsx`      |
| RWB-7       | Unit        | `src/shared/workbench.test.ts`; wiring in `Workbench.stories.tsx`      |
| RWB-8       | Component   | `Workbench.stories.tsx`                                                |
| RWB-9       | Unit        | `src/shared/workbench.test.ts`; focus in `Workbench.stories.tsx`       |
| RWB-10      | Unit        | `src/shared/workbench.test.ts`; button in `Workbench.stories.tsx`      |
| RWB-11      | Unit        | `src/shared/workbench.test.ts` (`initialWorkbench`)                    |
| RWB-12      | Component   | `Workbench.stories.tsx`; on opening a workspace in `workbench.feature` |
| RWB-13      | Unit        | `src/shared/workbench.test.ts`                                         |
| RWB-14      | Component   | `Workbench.stories.tsx`                                                |
| RWB-15      | Component   | `Workbench.stories.tsx`                                                |
| RWB-16      | Component   | `Workbench.stories.tsx`                                                |
| RWB-17      | Component   | `Workbench.stories.tsx`                                                |
| RWB-18      | Unit        | `src/shared/workbench.test.ts`; disposing in `Workbench.stories.tsx`   |
| RWB-19      | Component   | `Workbench.stories.tsx`                                                |

In `Workbench.stories.tsx` the rules for section content (RWB-14 to RWB-19) are
proven on section types made for the stories, which record what happens to their
content; no plugin with a main half is involved. `ContentTakesKeys` shows that
the tab control and the section deck leave an input in the content its keys,
except the one that leaves it (RSD-31). What a terminal does with all this is
owned by [terminal acceptance](../../terminal/acceptance/_index.md).

## Scenarios

The `.feature` files are the executable acceptance tests (see
[testing](../../../testing.md)); their steps are in `tests/acceptance/steps/`.

| Scenario                              | Validates            | Status        |
| ------------------------------------- | -------------------- | ------------- |
| The workbench fills an open workspace | RWB-1, RWB-9, RWB-12 | ✅ Executable |
