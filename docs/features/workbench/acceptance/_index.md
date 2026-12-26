# Workbench — Acceptance

State rules are owned by the **unit** tier, interactions by the **component** tier, and being shown
in an open workspace by the **system** tier (see [testing](../../../testing.md)).

| Requirement | Owning tier | Where                                                             |
| ----------- | ----------- | ----------------------------------------------------------------- |
| RWB-1       | System      | `.feature` scenario in this directory                             |
| RWB-2       | Unit        | `src/shared/workbench.test.ts`; wiring in `Workbench.stories.tsx` |
| RWB-3       | Unit        | `src/shared/workbench.test.ts`; wiring in `Workbench.stories.tsx` |
| RWB-4       | Component   | `Workbench.stories.tsx`                                           |
| RWB-5       | Unit        | `src/shared/workbench.test.ts`                                    |
| RWB-6       | Unit        | `src/shared/workbench.test.ts`; wiring in `Workbench.stories.tsx` |
| RWB-7       | Unit        | `src/shared/workbench.test.ts`; wiring in `Workbench.stories.tsx` |
| RWB-8       | Component   | `Workbench.stories.tsx`                                           |
| RWB-9       | Unit        | `src/shared/workbench.test.ts`; focus in `Workbench.stories.tsx`  |
| RWB-10      | Unit        | `src/shared/workbench.test.ts`; button in `Workbench.stories.tsx` |
| RWB-11      | Unit        | `src/shared/workbench.test.ts` (`initialWorkbench`)               |
