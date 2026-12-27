# Terminal

Feature code: **`TM`** (requirement IDs `RTM-*`; see [conventions](../../conventions.md)).

The **Terminal** feature runs any shell or process on a real pseudo-terminal and lets the
application's window drive it interactively: send input, receive output, resize it, kill it and learn
its exit code. It has no user interface yet; showing a terminal is an
[open seed](requirements.md#open-seeds-not-yet-specified).

- [Description](description.md) — what a session is and how it lives and ends.
- [Requirements](requirements.md) — behavioral requirements (`RTM-*`) and open seeds.
- [Acceptance](acceptance/_index.md) — which test tier owns each requirement.

Honors the global [constraints](../../constraints.md) (C-1: macOS, Windows and Linux) and
[definitions](../../definitions.md). The [cross-cutting requirements](../../cross-cutting.md) on
keyboard, mouse and theming apply once there is a user interface.
