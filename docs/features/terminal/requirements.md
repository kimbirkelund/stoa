# Terminal — Requirements

Behavioral requirements for terminal sessions and the terminal section (feature
code `TM`). See [conventions](../../conventions.md) for the ID scheme and
[foundations](../../_index.md#foundations) for `C-*`/`X-*`. Terms (session,
creator, session id, size, terminal section) are defined in
[description](description.md).

## Starting

- **RTM-1 (event) — Start a process.** When a session is requested with a
  command, arguments, a working directory, an environment and a size, the system
  shall run that command with those arguments, in that working directory and
  with that environment, on a new pseudo-terminal of that size.
- **RTM-2 (event) — Defaults.** When a session is requested without a working
  directory or without an environment, the system shall use the user's home
  directory or the application's own environment respectively. A session of a
  terminal section gets the environment of its node instead (RTM-27).
- **RTM-3 (unwanted) — Command cannot be started.** If the command of a
  requested session cannot be started, then the system shall reject the request
  with a message stating the reason, and leave no session under that id.
- **RTM-4 (unwanted) — Session id in use.** If a session is requested with the
  id of a running session, then the system shall reject the request with a
  message and leave the running session unaffected.

## Interacting

- **RTM-5 (event) — Input.** When input is written to a running session, the
  system shall deliver it unchanged and in order to that session's process.
- **RTM-6 (event) — Output.** When a session's process produces output, the
  system shall deliver it, in order and with the session's id, to the session's
  creator and to no other window.
- **RTM-7 (event) — Resize.** When a new size is given for a running session,
  the system shall change the size of that session's pseudo-terminal to it.
- **RTM-8 (unwanted) — Size below one.** If a size with fewer than 1 column or
  row is given, when starting or resizing a session, then the system shall use 1
  for that dimension.
- **RTM-9 (unwanted) — No such session.** If input, a resize or a kill is
  requested for an id with no running session, then the system shall ignore it.

## Ending

- **RTM-10 (event) — Kill.** When a running session is killed, the system shall
  end its process.
- **RTM-11 (event) — Exit.** When a session's process ends, the system shall
  report the exit code, with the session's id, to the session's creator, and
  free the id for a new session.
- **RTM-12 (event) — Window closed.** When the window that created a session is
  closed, the system shall end that session's process. Closing the window also
  quits the application process (RWS-16).
- **RTM-13 (event) — Application quits.** When the application quits, the system
  shall end the processes of all sessions, and quit once they have ended or
  could not be ended (RTM-15).
- **RTM-14 (unwanted) — Forced ending.** If a process that the system is ending
  (RTM-10, RTM-12, RTM-13) has not ended after a short grace period, then the
  system shall force it to end.
- **RTM-15 (unwanted) — Process that cannot be ended.** If a process cannot be
  forced to end, such as one of another user, then the system shall close its
  pseudo-terminal, and shall not let the process keep the application from
  quitting.

## Terminal section

The terminal is a built-in plugin. When the content of a section is created,
kept and disposed is specified by the
[Workbench](../workbench/requirements.md#section-types-and-content) (RWB-16 to
RWB-18), and how the app applies that to a plugin's content by the
[Plugins requirements](../plugins/requirements.md#content) (RPL-7 to RPL-9).

- **RTM-16 (event) — Runs a shell.** When a terminal section is first shown, the
  system shall start a session running `pwsh` for that section alone.
- **RTM-17 (event) — Keyboard input.** When the user types in a focused
  terminal, the system shall write the keystrokes to its session, including the
  keys that the tab control and the section deck act on elsewhere, and neither
  of those shall act on them. The one exception is a key bound to the section
  deck's `leaveContent`, `Escape` by default, which leaves the terminal and is
  not written to the session (RSD-31). When the user presses `Shift+Escape` and
  it is not bound so, the system shall write an escape to the session.
- **RTM-18 (event) — Rendered output.** When a terminal section's session
  delivers output, the system shall render it as a terminal does, including
  cursor addressing, colours, and the alternate screen, restoring the earlier
  screen when a program leaves the alternate screen.
- **RTM-19 (state) — Mouse reporting.** While the program in a terminal section
  has mouse reporting turned on, the system shall write the user's mouse actions
  in the terminal to its session as mouse reports.
- **RTM-20 (event) — Size follows the section.** When a terminal section is
  shown, also after having been hidden, or the space for the terminal in a shown
  terminal section changes, the system shall fit the terminal's columns and rows
  to that space and, if they changed, give the session the new size.
- **RTM-21 (state) — Survives a tab switch.** While a terminal section exists
  but is not shown, the system shall keep its process running and its size
  unchanged, and when the section is shown again shall show its screen, fitted
  to the space it then has (RTM-20), including output delivered in the meantime.
- **RTM-22 (event) — Ends with the section.** When a terminal section is
  removed, or its content is disposed for another reason such as its tab being
  closed, the system shall end its process.
- **RTM-23 (state) — Status while running.** While a terminal section's process
  is running, the system shall show the command it runs above the terminal.
- **RTM-24 (event) — Status after exit.** When a terminal section's process ends
  by itself, the system shall show "Exited (code N)", where N is the exit code,
  above the terminal, and keep the section and its last screen.
- **RTM-25 (unwanted) — Start failure.** If a terminal section's session cannot
  be started, then the system shall show the message of the rejection (RTM-3) in
  the section, and keep the section until the user removes it.
- **RTM-26 (ubiquitous) — Themed colours.** The system shall take a terminal's
  background, foreground, cursor, selection and 16 ANSI colours from the theme
  tokens in effect, reading them when the terminal is created and each time it
  is shown again.

- **RTM-27 (event) — Workspace and node.** When a terminal section starts its
  session, the system shall run the process with the environment that the host
  builds for the section's node id (RPL-58 to RPL-60), so that the process has
  `STOA_WORKSPACE` and `STOA_NODE`. Except on Windows, the system shall leave
  out of it the variables that describe a terminal the application was started
  from: `TMUX`, `TMUX_PANE`, `STY`, `WINDOW`, `WINDOWID`, `TERMCAP`, `COLUMNS`
  and `LINES`.

## Open seeds (not yet specified)

- **Flow control** — slowing down a process that produces output faster than it
  can be shown.
- **Page reload and frontend crash** — whether either ends the window's
  sessions. Until decided, they keep running until the window is closed, and
  their ids stay in use.
- **Children that outlive their shell** — a process started from a session that
  ignores the hang-up keeps running after its shell has ended. Whether to end it
  too is undecided.
- **Links in terminal output** — whether and how the user can open one. Until
  decided, clicking a link does nothing, since its address comes from whatever
  the process prints.
- **Resizing on Windows** — the terminal is not told that it runs on ConPTY,
  whose handling of a resize differs, so lines scrolled out of view may be lost
  when the number of rows increases.
- **Predefined programs** — the list of shells and other programs the user can
  choose to start.
- **Theme change while shown** — applying a new theme to terminals that are
  already shown. It depends on how the app
  [announces a theme change](../../cross-cutting.md#open-seeds-not-yet-specified).
