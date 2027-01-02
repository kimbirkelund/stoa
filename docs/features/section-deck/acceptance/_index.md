# Section deck — Acceptance

There are **no system-tier scenarios** and no `.feature` file: nothing here
needs a real Electron process. Every requirement is owned by the unit or
component tier (see [testing](../../../testing.md)); the rules live in one pure
module, and component stories assert wiring only.

| Requirement | Owning tier | Where                                                                                |
| ----------- | ----------- | ------------------------------------------------------------------------------------ |
| RSD-1       | Unit        | `src/shared/sections.test.ts` (`deckLayout`); rendering in `SectionDeck.stories.tsx` |
| RSD-2       | Unit        | `src/shared/sections.test.ts` (`deckLayout`); rendering in component                 |
| RSD-3       | Unit        | `src/shared/sections.test.ts` (`deckLayout`); spine wiring in component              |
| RSD-4       | Unit        | `src/shared/sections.test.ts` (`restOffsets`, `deckLayout`)                          |
| RSD-5       | Unit        | `src/shared/sections.test.ts` (`deckLayout`); rendering in component                 |
| RSD-6       | Unit        | `src/shared/sections.test.ts` (`deckLayout`); rendering in component                 |
| RSD-7       | Component   | `SectionDeck.stories.tsx`                                                            |
| RSD-8       | Unit        | `src/shared/sections.test.ts` (`clampWidth`, `resizeByKey`); wiring in component     |
| RSD-9       | Unit        | `src/shared/sections.test.ts` (`revealScroll`); wiring in component                  |
| RSD-10      | Component   | `SectionDeck.stories.tsx`                                                            |
| RSD-11      | Component   | `SectionDeck.stories.tsx`                                                            |
| RSD-12      | Component   | `SectionDeck.stories.tsx`                                                            |
| RSD-13      | Component   | `SectionDeck.stories.tsx` (controlled stories; no Electron access)                   |
| RSD-14      | Unit        | `src/shared/sections.test.ts` (`scrollMotion`); wiring in component                  |
| RSD-14      | Component   | `SectionDeck.stories.tsx`                                                            |
| RSD-15      | Unit        | `src/shared/sections.test.ts` (`resolveDeckCommand`); wiring in component            |
| RSD-16      | Component   | `SectionDeck.stories.tsx`                                                            |
| RSD-17      | Component   | `SectionDeck.stories.tsx`                                                            |
| RSD-18      | Unit        | `src/shared/sections.test.ts` (focused id after a list change); wiring in component  |
| RSD-19      | Component   | `SectionDeck.stories.tsx`                                                            |
| RSD-20      | Component   | `SectionDeck.stories.tsx` (deck inside a tab control)                                |
| RSD-21      | Unit        | `src/shared/sections.test.ts` (`focusTarget`); reveal and focus in component         |
| RSD-22      | Unit        | `src/shared/sections.test.ts` (`focusTarget`); wiring in component                   |
| RSD-23      | Component   | `SectionDeck.stories.tsx`                                                            |
| RSD-24      | Unit        | `src/shared/sections.test.ts` (focused id on removal); reveal and focus in component |
| RSD-25      | Component   | `SectionDeck.stories.tsx`                                                            |
| RSD-26      | Unit        | `src/shared/sections.test.ts` (`isFullyVisible`, `revealTarget`); component wiring   |
| RSD-27      | Component   | `SectionDeck.stories.tsx`; easing in unit (`revealMotion`)                           |
| RSD-28      | Unit        | `src/shared/sections.test.ts` (`focusedSection`); reports and focus in component     |
| RSD-29      | Unit        | `src/shared/sections.test.ts` (`isReplaced`); view and focus in component            |
| RSD-30      | Unit        | `src/shared/sections.test.ts` (`resolveDeckCommand`); focus target in component      |
| RSD-31      | Unit        | `src/shared/sections.test.ts` (`isLeaveChord`); focus and nesting in component       |
| RSD-32      | Component   | `SectionDeck.stories.tsx` (`HandleEntersDuringReveal`, `HandleScrolls`)              |
