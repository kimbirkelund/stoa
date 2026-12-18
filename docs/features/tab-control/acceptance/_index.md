# Tab control — Acceptance

There are **no system-tier scenarios** and no `.feature` file: nothing here needs a real Electron
process. Every requirement is owned by the unit or component tier (see
[testing](../../../testing.md)); the rules live in one pure module, and component stories assert
wiring only.

| Requirement | Owning tier | Where                                                                           |
| ----------- | ----------- | ------------------------------------------------------------------------------- |
| RTC-1       | Component   | `TabControl.stories.tsx`                                                        |
| RTC-2       | Component   | `TabControl.stories.tsx`                                                        |
| RTC-3       | Unit        | `src/shared/tabs.test.ts` (`navigate`); wiring in the component tier            |
| RTC-4       | Component   | `TabControl.stories.tsx`                                                        |
| RTC-5       | Unit        | `src/shared/tabs.test.ts` (`regionInDirection`); wiring in component            |
| RTC-6       | Unit        | `src/shared/tabs.test.ts` (`selectionAfterClose`); wiring in component          |
| RTC-7       | Component   | `TabControl.stories.tsx`                                                        |
| RTC-8       | Unit        | `src/shared/tabs.test.ts` (`mergeKeymap`, `resolveCommand`)                     |
| RTC-9       | Unit        | `src/shared/tabs.test.ts` (`parseOrientation`); `aria-orientation` in component |
| RTC-10      | Component   | `TabControl.stories.tsx` (CSS-only layout stories)                              |
| RTC-11      | Component   | `TabControl.stories.tsx` (theming stories)                                      |
| RTC-12      | Component   | `TabControl.stories.tsx`                                                        |
| RTC-13      | Component   | `TabControl.stories.tsx` (controlled stories; no Electron access)               |
| RTC-14      | Unit        | `src/shared/tabs.test.ts` (`reorderTarget`, `moveItem`); wiring in component    |
| RTC-15      | Unit        | `src/shared/tabs.test.ts` (`dropIndex`, `moveItem`); drag wiring in component   |
| RTC-16      | Component   | `TabControl.stories.tsx`                                                        |
| RTC-17      | Component   | `TabControl.stories.tsx`                                                        |
| RTC-18      | Component   | `TabControl.stories.tsx`                                                        |
