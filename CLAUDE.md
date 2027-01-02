# How to behave

Read README.md

## Docs

Requirements live in `docs/` in EARS syntax. Every directory has an `_index.md`
— read it first. Feature requirements live under `docs/features/<name>/`.

## Plugin contract

The contract is the exports of `@stoa/plugin-api`, the manifest format and the
plugin IPC bridge.

- Extending the contract to build a new plugin, or a feature of an existing
  plugin, is fine, but only after an explicit design the user has agreed to.
  Never extend it as a side effect of other work.
- Every contract change updates the plugin documentation
  ([`docs/features/plugins/`](docs/features/plugins/_index.md),
  [`docs/architecture.md`](docs/architecture.md),
  [`docs/plugin-guide/`](docs/plugin-guide/_index.md)) in the same change.
- Every contract change regenerates the API reports (`./build.ps1 -DoLint -Fix`)
  and keeps `examples/hello-plugin` passing
  (`./build.ps1 -DoTest -Kinds Example`).
- Adding to the contract bumps the minor in
  [`platform/version.json`](platform/version.json); breaking it bumps the major.
  Every new exported member carries `@since`. Until `@stoa/plugin-api` has first
  been released, a contract change does not change the version.

## Testing

Three tiers (see [`docs/testing.md`](docs/testing.md)): **unit** (vitest, pure
logic), **component** (Storybook + addon-vitest, stories-as-tests in a browser),
**system** (playwright-bdd, real Electron). Test at the lowest tier that can
prove the behavior; a rule lives in one pure module, unit-tested. Develop
unit-tier logic **test-first (TDD)** whenever practical. Run with
`./build.ps1 -DoTest`
(`-Kinds Unit|Component|System|SystemBackground|SystemForeground|All|Packaged|Example`).
`All` is Unit, Component and System; it leaves out `Packaged` and `Example`.
`System` is both `SystemBackground` and `SystemForeground`: the latter is the
scenarios tagged `@foreground`, which take the operating system's focus. When to
run these locally:

- `System` — run when unit and component tests do not sufficiently cover the
  change, when the change is likely to have broken a system scenario, or when it
  adds or edits a feature file, a step definition or the test support under
  `tests/`. This is the judgement of whoever makes the change. Changes that
  usually call for it include process startup and launch arguments, wiring
  between the two processes, the control endpoint, plugin loading and anything a
  scenario drives directly. When only some scenarios are at risk, running those
  is enough (`-TestFilter`, with the kind chosen as below). When the system tier
  is needed, run `SystemBackground`; run `SystemForeground` only when the change
  touches how the window is shown or focused, or one of the `@foreground`
  scenarios.
- `Packaged` — run when changing how the app is packaged or finds its built-in
  plugins.
- `Example` — run when changing the plugin contract, the plugin build or the
  example; needs the network.

`playwright` is a direct devDependency — playwright-bdd resolves it top-level;
don't drop it even though `@playwright/test` also pulls it transitively (a
second copy de-hoists it and breaks the system tier).

## Committing & Pushing

- Before committing, run `./build.ps1 -DoLint` and
  `./build.ps1 -DoTest -Kinds Unit,Component` (runs those two tiers; does not
  build the app), add the system tier (the half or halves) under the conditions
  in [Testing](#testing), and fix any failures. Never commit code that does not
  lint clean, that fails a tier you ran, or that is known not to build or to
  fail a tier.
- When reporting finished work, name the tiers run and, when the system tier was
  left to CI, say so.
- CI runs all three tiers on Linux, Windows and macOS for each pull request and
  is the gate for the system tier, so a change lands through a pull request, not
  a direct push to `main`.
- The Claude Code hooks format each edit but run neither the type check nor the
  API report check, so still run `-DoLint` before every commit.
- Only commit if explicitly allowed by the human.
- Only push if explicitly allowed by the human.
- Use [Conventional Commits](https://www.conventionalcommits.org)
  (`type: subject`, e.g. `feat:`, `fix:`, `docs:`, `test:`, `refactor:`,
  `chore:`, `ci:`, `build:`), single-line.
- Never include yourself as co-author.

## Renovate

Renovate auto-merges non-major dependency PRs onto `main` (gated on green CI).
Always `git fetch` and rebase before pushing. When rebasing over a Renovate
commit, never revert its version bumps — keep the newer version it chose.
