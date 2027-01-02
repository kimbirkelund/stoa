# Stoa — Agentic Development Environment

[![CI](https://github.com/kimbirkelund/stoa/actions/workflows/ci.yml/badge.svg)](https://github.com/kimbirkelund/stoa/actions/workflows/ci.yml)
[![Storybook](https://github.com/kimbirkelund/stoa/actions/workflows/storybook.yml/badge.svg)](https://kimbirkelund.github.io/stoa/)

## Tech stack

Built on **Electron** (Chromium + Node, TypeScript), chosen for consistent
cross-platform rendering and a mature ecosystem for hosting terminals and
rendering arbitrary file types. Core components:

- **Terminal hosting** — `@xterm/xterm` (emulator) + `node-pty` (cross-platform
  PTY, incl. Windows ConPTY), in the built-in terminal plugin
  ([`plugins/terminal/`](plugins/terminal/)).
- **Code & diffs** — Monaco editor.
- **Syntax highlighting** — Shiki.
- **Markdown & diagrams** — markdown-it + Mermaid (+ KaTeX for math).
- **UI framework** — React.

## Component showcase

**Storybook** is used for designing, documenting, and reviewing React components
in isolation. It runs in a **browser** (Chromium engine, to match the app's
frontend), not in Electron — so components must keep the Electron boundary
(preload/IPC) injectable (props/callbacks) and be free of direct IPC access, so
the showcase can render and mock them. Stories live next to their components
(`*.stories.tsx` under `src/frontend/src/`, `platform/src/` and
`plugins/*/src/`). A theme toolbar switches between the default theme tokens
(the shared ones are in `platform/src/theme.css`) and a sample dark theme that
only Storybook uses.

- `./build.ps1 -DoStorybook` — serve the showcase locally (browser, port 6006).
- `./build.ps1 -DoStorybook -Static` — build the static site to
  `storybook-static/`.
- On push to `main`, the [Storybook workflow](.github/workflows/storybook.yml)
  publishes the static showcase to **GitHub Pages**.

## Testing

Three tiers (full strategy: [`docs/testing.md`](docs/testing.md)):

- **Unit** — vitest, pure logic, node, fast (`*.test.ts` beside the module).
  Built test-first (TDD) when practical.
- **Component** — Storybook + `@storybook/addon-vitest`: stories run as tests in
  a headless browser (`*.stories.tsx` beside the component).
- **System** — playwright-bdd: real Electron, end-to-end (the `.feature` files
  under `docs/features/**/acceptance/`).

`./build.ps1 -DoTest` runs all three; `-Kinds Unit|Component|System|All` selects
a subset. `System` has two halves: `-Kinds SystemForeground` runs the scenarios
tagged `@foreground`, which take the operating system's focus, and
`-Kinds SystemBackground` runs the rest. `-Kinds Packaged`, which is not part of
`All`, packages the app unsigned and runs smoke tests against the packaged
executable; CI runs it too. `-Kinds Example`, also not part of `All`, builds a
copy of the [example plugin](examples/hello-plugin/) outside the repository
against the packed `@stoa/plugin-api` and loads it in the app. It proves that a
third party's plugin project needs nothing else of this repository. It needs the
network; CI runs it on Linux.

## Development

Requirements written in EARS syntax are used to guide which feature to work on
and to generate acceptance tests in BDD style for these features. Acceptance
tests are turned executable and used as basis for the coding.

## Build / test / run

Use [`build.ps1`](build.ps1) (PowerShell) as the entry point. It installs
dependencies on demand and repairs the Electron binary if the postinstall was
gated.

```pwsh
./build.ps1 -DoInstall              # install deps + ensure Electron binary
./build.ps1 -DoBuild                # app → out/, each plugin → out/plugins/<id>/
./build.ps1 -DoRun                  # run the app in development
./build.ps1 -DoRun -PluginDir ...   # also load the plugins in these directories
./build.ps1 -DoRun -Inspect         # open the backend inspector on port 5858
./build.ps1 -DoCli ...              # run the command-line client, see below
./build.ps1 -DoLint                 # lint, format, type and API report checks
./build.ps1 -DoLint -Fix            # auto-fix lint, format and API reports
./build.ps1 -DoTest                 # build + Playwright acceptance tests
./build.ps1 -DoTest -SkipBuild      # run tests against the existing build
./build.ps1 -DoTest -TestFilter ... # only tests matching a regex
./build.ps1 -DoTest -ListTests      # list matching tests without running
./build.ps1 -DoTest -Kinds Packaged # package the app (unsigned) and smoke-test it
./build.ps1 -DoTest -Kinds Example  # build the example plugin outside the repo and load it
./build.ps1 -DoStorybook            # serve the component showcase (browser)
./build.ps1 -DoStorybook -Static    # build the static showcase site
```

`-PluginDir` takes one or more directories that each hold built plugins, one per
child directory, such as the `dist/` of a copy of the
[example plugin](examples/hello-plugin/). It refuses a directory that does not
exist, or that is itself a plugin. A change to a plugin takes effect when the
app is restarted. `-Inspect` also turns on source maps; its inspector shows the
app's backend process, with the plugins' backends. Debug frontends in the
window's DevTools. The two can be combined.

Add `-Quiet` to suppress output on success, `-Verbose` for diagnostics.

Claude Code hooks in [`.claude/settings.json`](.claude/settings.json) format the
files Claude edits or dirties, via
[`scripts/Format-Path.ps1`](scripts/Format-Path.ps1). Gitignored files,
generated files such as the API reports and file types without a formatter are
left alone. The same dispatcher can be run by hand on a path:
`./scripts/Format-Path.ps1 <path>`. The hooks only act once you have trusted the
folder in Claude Code.

Markdown is linted by markdownlint-cli2
([`.markdownlint-cli2.jsonc`](.markdownlint-cli2.jsonc)) and wrapped at 80
columns by Prettier.

## Command line

The command-line client lets a script or an agent list, create, open and close
workspaces, and list and run the commands of an open one.

An installed Stoa has one command, `stoa`. With `workspaces`, `commands` or
`run` as first argument it runs the client, as in `stoa workspaces list`;
otherwise it starts the app with the arguments given. The launcher is in the
`bin` directory of the app's resources. To put it on `PATH`:

- **macOS:** make a symbolic link to it, such as

  ```sh
  sudo mkdir -p /usr/local/bin
  sudo ln -s /Applications/Stoa.app/Contents/Resources/bin/stoa /usr/local/bin/stoa
  ```

- **Windows:** add the `resources\bin` directory of the installation to `PATH`,
  by default `%LOCALAPPDATA%\Programs\stoa\resources\bin`.
- **Linux (deb):** nothing to do; it is installed as `/usr/bin/stoa`.
- **Linux (AppImage):** there is no command line outside the app. Use the deb.

Inside a terminal section, `stoa` is on `PATH` with no setup, also in an
AppImage for as long as that app runs, and in an app run with `-DoRun`.

From a checkout, run the client with `-DoCli`, followed by its arguments:

```pwsh
./build.ps1 -DoCli workspaces list --json
./build.ps1 -DoCli workspaces create work
./build.ps1 -DoCli workspaces open work --background
./build.ps1 -DoCli commands list -w work
./build.ps1 -DoCli run sections.add -w work --node sections-2 --type terminal
./build.ps1 -DoCli workspaces close work
```

`-DoCli` builds the app first; add `-SkipBuild` to use the existing build. Build
output goes to standard error. At a PowerShell prompt, quote `'--'` and
`'--position=1,2'`, which PowerShell would otherwise drop and split. With
`--json` the client prints one JSON value. Its exit code is 0 on success, 1 when
the command failed, 2 on wrong usage, 3 when the workspace is not open and 4
when it is not known. See [Command-line client](docs/features/cli/_index.md) for
the grammar and the error codes.

## Documentation

See [`docs/`](docs/_index.md). Every documentation directory has an `_index.md`
that introduces the section and links its contents — to understand a section,
read its `_index.md` first.

To write a plugin for Stoa, start with the
[plugin guide](docs/plugin-guide/_index.md).
