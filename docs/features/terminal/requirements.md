# Terminal — Requirements

Behavioral requirements for terminal sessions (feature code `TM`). See
[conventions](../../conventions.md) for the ID scheme and [foundations](../../_index.md#foundations)
for `C-*`/`X-*`. Terms (session, creator, session id, size) are defined in
[description](description.md).

## Starting

- **RTM-1 (event) — Start a process.** When a session is requested with a command, arguments, a
  working directory, an environment and a size, the system shall run that command with those
  arguments, in that working directory and with that environment, on a new pseudo-terminal of that
  size.
- **RTM-2 (event) — Defaults.** When a session is requested without a working directory or without an
  environment, the system shall use the user's home directory or the application's own environment
  respectively.
- **RTM-3 (unwanted) — Command cannot be started.** If the command of a requested session cannot be
  started, then the system shall reject the request with a message stating the reason, and leave no
  session under that id.
- **RTM-4 (unwanted) — Session id in use.** If a session is requested with the id of a running
  session, then the system shall reject the request with a message and leave the running session
  unaffected.

## Interacting

- **RTM-5 (event) — Input.** When input is written to a running session, the system shall deliver it
  unchanged and in order to that session's process.
- **RTM-6 (event) — Output.** When a session's process produces output, the system shall deliver it,
  in order and with the session's id, to the session's creator and to no other window.
- **RTM-7 (event) — Resize.** When a new size is given for a running session, the system shall change
  the size of that session's pseudo-terminal to it.
- **RTM-8 (unwanted) — Size below one.** If a size with fewer than 1 column or row is given, when
  starting or resizing a session, then the system shall use 1 for that dimension.
- **RTM-9 (unwanted) — No such session.** If input, a resize or a kill is requested for an id with no
  running session, then the system shall ignore it.

## Ending

- **RTM-10 (event) — Kill.** When a running session is killed, the system shall end its process.
- **RTM-11 (event) — Exit.** When a session's process ends, the system shall report the exit code,
  with the session's id, to the session's creator, and free the id for a new session.
- **RTM-12 (event) — Window closed.** When the window that created a session is closed, the system
  shall end that session's process and leave the sessions of other windows running.
- **RTM-13 (event) — Application quits.** When the application quits, the system shall end the
  processes of all sessions, and quit once they have ended or could not be ended (RTM-15).
- **RTM-14 (unwanted) — Forced ending.** If a process that the system is ending (RTM-10, RTM-12,
  RTM-13) has not ended after a short grace period, then the system shall force it to end.
- **RTM-15 (unwanted) — Process that cannot be ended.** If a process cannot be forced to end, such as
  one of another user, then the system shall close its pseudo-terminal, and shall not let the process
  keep the application from quitting.

## Open seeds (not yet specified)

- **Flow control** — slowing down a process that produces output faster than it can be shown.
- **Page reload and renderer crash** — whether either ends the window's sessions. Until decided, they
  keep running until the window is closed, and their ids stay in use.
- **Children that outlive their shell** — a process started from a session that ignores the hang-up
  keeps running after its shell has ended. Whether to end it too is undecided.
- **Terminal section** — showing a session in the user interface, as a section of the
  [Workbench](../workbench/_index.md), with keyboard, mouse and theming (X-1, X-2, X-3).
- **Predefined programs** — the list of shells and other programs the user can choose to start.
