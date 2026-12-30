# Terminal

Feature code: **`TM`** (requirement IDs `RTM-*`; see
[conventions](../../conventions.md)).

The **Terminal** feature runs any shell or process on a real pseudo-terminal and
lets the application's window drive it interactively: send input, receive
output, resize it, kill it and learn its exit code. A terminal section in the
[Workbench](../workbench/_index.md) shows such a process and lets the user work
in it.

- [Description](description.md) — what a session is and how it lives and ends,
  and the terminal section.
- [Requirements](requirements.md) — behavioral requirements (`RTM-*`) and open
  seeds.
- [Acceptance](acceptance/_index.md) — which test tier owns each requirement.

Honors the global [constraints](../../constraints.md) (C-1: macOS, Windows and
Linux) and [definitions](../../definitions.md), and the
[cross-cutting requirements](../../cross-cutting.md) (X-1 keyboard, X-2 mouse,
X-3 theming).
