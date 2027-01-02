# Testing strategy

Stoa tests in three tiers. Each tier tests a different **boundary**; together
they form a pyramid (many fast unit tests, fewer component tests, few system
tests). Write tests at the **lowest tier that can prove the behavior** — push
logic down so it can be unit-tested rather than only exercised end-to-end.

## The tiers

| Tier          | Tool                                                                                                           | Environment                 | Owns                                                                            | Lives in                                                                    |
| ------------- | -------------------------------------------------------------------------------------------------------------- | --------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| **Unit**      | [vitest](https://vitest.dev)                                                                                   | node, fast                  | Pure logic — no DOM, no Electron                                                | `*.test.ts(x)` colocated beside the module; build tool tests (`*.test.mjs`) |
| **Component** | Storybook + [`@storybook/addon-vitest`](https://storybook.js.org/docs/writing-tests/integrations/vitest-addon) | headless browser (Chromium) | A component in isolation: rendering, interactions, the props/callbacks contract | `*.stories.tsx` colocated beside the component                              |
| **System**    | [playwright-bdd](https://github.com/vitalets/playwright-bdd)                                                   | real Electron app           | End-to-end behavior with real effects (disk, IPC, windows)                      | `docs/features/**/acceptance/*.feature` + steps in `tests/acceptance/`      |

The unit tier also runs the tests of the build scripts and the plugin build
command, `scripts/**/*.test.mjs` and `platform/tools/**/*.test.mjs`. Some do
real Vite builds and so take longer than the other unit tests.

## The boundary, in one line

- **Unit** — is this input/rule correct? (the logic)
- **Component** — does the component render it and call back correctly? (the UI
  contract)
- **System** — does the whole app actually do it? (the real effect)

A rule lives in **one** place (a pure module, unit-tested); the component
imports it and is tested only for surfacing/wiring; the system test proves the
real effect. Don't re-enumerate unit cases at the component tier, or component
cases at the system tier.

## System tier — background launch

System tests start the app with `--background` (RSH-2) by default, so that a
local run takes focus from the developer as little as it can. Tag a scenario
`@foreground` when it takes the operating system's focus. Its apps start without
the argument, as when a user starts the app.

A local run also starts the app with `--position=0,0` (RSH-3), in both kinds, so
that its windows always land in the same corner of the screen instead of in the
middle of the developer's work. A launch that names its own `--position` keeps
it. A run with the `CI` environment variable set does not use the default, and
neither do the example and packaged tests.

The tag splits the tier into two kinds: `SystemBackground`, the scenarios
without it, and `SystemForeground`, the scenarios with it. `System` is both and
runs the background scenarios first, so that focus is taken only at the end of a
run.

## Component tier — motion

A story that asserts on motion driven by animation frames or timers controls the
clock and asserts exact values; it does not sleep for a fixed time and then
sample, because a busy machine may not have run the frame or timer by then.

## TDD

Unit-tier logic is developed **test-first (red → green → refactor) whenever
practical** — write the failing `*.test.ts`, then the implementation. This is
the main reason to push logic into pure modules: it makes test-first cheap.

## Worked example — workspace name validation

- **Unit** (`workspace-name.test.ts`): every case of the name rule
  `^[a-zA-Z][a-zA-Z0-9_-]*$` and case-insensitive duplicate detection (RWL-3/4).
- **Component** (`WorkspaceLauncher.stories.tsx`): typing an invalid/duplicate
  name surfaces the error and does **not** call `onCreate`; a valid name calls
  it.
- **System** (`workspace-launcher/acceptance`): creating a workspace actually
  writes a file in the config dir and opens it.

## Authoring acceptance scenarios (`@wip`)

Write the system-tier scenarios for a feature **up front**, then implement
outside-in. Tag the not-yet-built ones `@wip`; they are excluded from generation
by `tags: 'not @wip'` in `playwright.config.ts`, so their undefined steps don't
fail the suite. Un-`@wip` each scenario as its slice lands. A placeholder
"walking skeleton" scenario (asserting only that the surface appears) is a good
first executable scenario while the real behavior is still `@wip`.

## Running

| Command                                       | Runs                                            |
| --------------------------------------------- | ----------------------------------------------- |
| `./build.ps1 -DoTest`                         | all three tiers (`-Kinds All`, the default)     |
| `./build.ps1 -DoTest -Kinds Unit`             | unit only                                       |
| `./build.ps1 -DoTest -Kinds Component`        | component (story) tests only                    |
| `./build.ps1 -DoTest -Kinds System`           | Electron BDD acceptance only                    |
| `./build.ps1 -DoTest -Kinds SystemBackground` | the scenarios that do not take focus            |
| `./build.ps1 -DoTest -Kinds SystemForeground` | the scenarios tagged `@foreground`              |
| `./build.ps1 -DoTest -Kinds Unit,Component`   | a subset (comma-separated)                      |
| `./build.ps1 -DoTest -Kinds Packaged`         | the packaged app, not part of `All` (see below) |
| `./build.ps1 -DoTest -Kinds Example`          | the example plugin, not part of `All`           |

`-Kinds` accepts `All` (default), `Unit`, `Component`, `System`,
`SystemBackground`, `SystemForeground`, `Packaged`, `Example`. The underlying
npm scripts are `test:unit`, `test:component`, and `test:acceptance`. The
component tier needs the Chromium browser binary
(`npx playwright install chromium`); `build.ps1` ensures it before running that
tier.

### Before a commit

Lint and the unit and component tiers always run:

```
./build.ps1 -DoLint
./build.ps1 -DoTest -Kinds Unit,Component
```

The system tier also runs locally when one of these holds:

- unit and component tests do not sufficiently cover the change;
- the change is likely to have broken a system scenario;
- the change adds or edits a feature file, a step definition or the test support
  under `tests/`.

This is the judgement of whoever makes the change, person or agent. Changes that
usually call for it include process startup and launch arguments, wiring between
the two processes, the control endpoint, plugin loading and anything a scenario
drives directly. When only some scenarios are at risk, running those is enough
(`-TestFilter`, with the kind chosen as below).

When the system tier is needed locally, run `SystemBackground`, which does not
take focus. Run `SystemForeground` only when the change touches how the window
is shown or focused, or one of the `@foreground` scenarios. CI runs both on
every pull request.

Do not commit code that fails a tier that was run, or that is known to fail one.
A report of finished work names the tiers run and, when the system tier was left
to CI, says so.

### CI

CI runs on every pull request and on every push to `main`. It runs the unit,
component and system tiers and `-Kinds Packaged` on Linux (under `xvfb-run`),
Windows and macOS, and `-Kinds Example` on Linux. CI on the pull request is the
gate for the system tier, so a change lands through a pull request, not a direct
push to `main`.

## The packaged app

The tiers run the unpackaged build in `out/`, which cannot show that the package
lacks a file or that the app looks for its plugins in the wrong place.
`-Kinds Packaged` covers that with a few smoke tests, `tests/packaged/`: it
packages the app with electron-builder into a temporary directory outside the
repository and tests that package. The packaged executable must offer the
built-in section types and run a command in a terminal, whose shell finds the
shipped `stoa`. The shipped `stoa` launcher must run `workspaces list` and exit
with the client's code, also for an unknown workspace, and must open a
workspace, run a command in it and close it. It is not a tier: test behavior in
the tiers, and only the shipped layout here.

The package is **unsigned**, also on a machine that has a certificate, and is
not published. So this does not show that a signed build works, such as a signed
macOS app loading the terminal's native module; check that when preparing a
release.

It is not part of `All`, to keep the default run fast. CI runs it on every
platform.

## The example plugin

Inside the repository, the tiers resolve the platform as source and find the
root's dependencies, so they cannot show that a third party's plugin project
works. `-Kinds Example` covers that: it packs the platform, copies
[`examples/hello-plugin/`](../examples/hello-plugin/) to a temporary directory
outside the repository, installs the tarball there, runs the example's own type
check, tests and build, and runs the app on the built plugin (`tests/example/`).
Like `-Kinds Packaged`, it is not a tier: test behavior in the tiers, and only
what a plugin project outside the repository gets here.

It **needs the network**, to install the example's dependencies. It is not part
of `All`, because it needs the network and takes minutes. CI runs it on Linux
only: one platform proves the packaging, and the system tier covers loading on
every platform.

How a plugin author tests a plugin, with the example's own tests, is in the
plugin guide under [Testing a plugin](plugin-guide/testing.md).
