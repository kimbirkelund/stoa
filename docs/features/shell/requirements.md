# Shell — Requirements

The **Shell** is the application platform that hosts all other features: the
window and application lifecycle. Workspace lifecycle and project navigation are
their own features (see below); the Shell only brings the application to a ready
state in which they run.

See the foundations for [constraints](../../constraints.md) (C-\*),
[cross-cutting requirements](../../cross-cutting.md) (X-\*), and
[definitions](../../definitions.md) (Workspace, Project).

## Startup

- **RSH-1 — Cross-platform startup.** When started on a supported platform
  (macOS, Windows, or Linux), the system shall reach a ready state. _Depends on:
  C-1._
- **RSH-2 (event) — Launch in the background.** When the system is started with
  the command-line argument `--background`, the system shall show its window
  without asking the operating system for focus. This is best effort: the
  operating system may still give the window focus, on macOS the window also
  comes to the front of the other windows, and Wayland does not support it. If
  another process already has the workspace open, its window is still brought to
  the front (RWS-7).
- **RSH-3 (event) — Place the window.** When the system is started with the
  command-line argument `--position=x,y`, where `x` and `y` are integers that
  may each be negative, the system shall open its window with the top-left
  corner at those screen coordinates. The operating system may adjust the
  position: macOS keeps the window's top edge on a screen, and may also move
  horizontally a window that would lie wholly outside the screen. A malformed
  value is ignored, and the window opens where it would without the argument.
  The system shall not move the window back on screen, not even when asked to
  focus it (`window.focus`). Under a native Wayland session the argument has no
  effect, because an application cannot place its own window there. If another
  process already has the workspace open, its window is brought to the front
  where it is (RWS-7).
- **RSH-4 (unwanted) — Refuse a client command.** If the system is started as an
  app with `workspaces`, `commands` or `run` as its first argument that is not a
  flag, the value of a flag or the path of the app in development, then the
  system shall write to standard error that the `stoa` launcher is the way in,
  and exit with code 2 without opening a window. Those are commands of the
  [command-line client](../cli/_index.md).

## Hosted features

Behavior formerly listed here has moved to dedicated features:

- **[Workspaces](../workspaces/_index.md)** (`RWS-*`) — startup resolution
  (command line / launcher), history, and unopenable-workspace handling.
- **[Workspace launcher](../workspace-launcher/_index.md)** (`RWL-*`) — the
  launcher's select / open / create branches.
- **[Projects](../projects/_index.md)** (`RPJ-*`) — active projects as tabs.

## Open seeds (not yet specified)

To be elaborated as feature work proceeds:

- **Keyboard model** — focus order, shortcut scheme, command palette (drives
  X-1).
- **Shortcut discoverability** — making keyboard operations discoverable.
