# Terminal — Description

A **session** is one process running on its own pseudo-terminal. The process
sees a real terminal, so interactive shells and full-screen programs behave as
they do in any terminal emulator.

The terminal is a [built-in plugin](../plugins/description.md),
`plugins/terminal/`, and uses only the plugin contract. Its backend runs the
sessions; its frontend contributes the terminal section type. The two talk over
the plugin's channel.

## Terms

- **Creator.** The window that started the session. It alone receives the
  session's output and exit.
- **Session id.** The name the creator gives the session when starting it. The
  creator chooses it, so that it can listen for the session's output before the
  process starts and miss none of it.
- **Size.** The width and height of the pseudo-terminal, in columns and rows of
  characters.
- **Terminal section.** A section of the
  [Workbench](../workbench/description.md#section-types) that shows one session
  and lets the user interact with it.

## Starting a session

| Field             | Meaning                                                              |
| ----------------- | -------------------------------------------------------------------- |
| Session id        | Identifies the session; not in use by another running session.       |
| Command           | The program to run. Any program, not only a shell.                   |
| Arguments         | Optional; none by default.                                           |
| Working directory | Optional; the user's home directory by default.                      |
| Node id           | Optional; the layout node the process is for.                        |
| Environment       | Optional; by default that of the node, else the application's own.   |
| Size              | Columns and rows. Each is at least 1; a smaller value is taken as 1. |

## Life of a session

A session runs from a successful start until its process exits, by itself or
because it was killed. Its id is then free to be used again. Input, resizing and
killing have no effect on a session that is not running, since a process can
exit at any moment, also just before such a request arrives.

Ending a session, by killing it, closing its window or quitting, first asks the
process to end, so that a shell can save its history. A process that is still
there after a grace period of 2 seconds is forced. On Windows a process cannot
be asked: its terminal is closed, and it is terminated.

A process that cannot be forced, such as one of another user, has its terminal
closed, which most processes take as a reason to end. One that stays
nevertheless does not stop the application from quitting, which takes about 4
seconds then.

Apart from such a process, a session ends at the latest when its creator is
closed or the application quits, so its own process is not left behind.
Processes started by that process can be; see the
[open seeds](requirements.md#open-seeds-not-yet-specified).

Output is passed on as it arrives and is not kept: output from before the
creator listened cannot be asked for again.

## The terminal section

"Add terminal" in the workbench adds a terminal section, whose type the terminal
plugin contributes. It runs `pwsh -NoLogo` in a session of its own, started when
the section is first shown. It is 640 pixels wide at first and at least 240.

The section tells the backend its node id, and the shell gets the environment
that the host builds for that node
([Processes for a node](../plugins/description.md#processes-for-a-node)):
`STOA_WORKSPACE` names the workspace, `STOA_NODE` is the section's own id, and
in a packaged app `stoa` is on `PATH`. On macOS and Linux, the variables that
describe a terminal the app was started from, such as `TMUX`, are left out
(RTM-27).

A thin bar above the terminal shows the status and the "Remove section" button:

| Status          | Bar shows                           |
| --------------- | ----------------------------------- |
| Running         | The command.                        |
| Exited          | "Exited (code N)".                  |
| Failed to start | The message stating why it did not. |

The terminal below it fills the rest of the section and works for line-mode
shells and full-screen programs alike. A click in it gives it focus. It then
receives all typing, including the key chords that the tab control and the
section deck use elsewhere, since full-screen programs use them too. The one
exception is `Escape`, which leaves the terminal for its section element
(RSD-31) and does not reach the session. `Shift+Escape` sends the program an
escape instead. The key that leaves can be rebound through the section deck's
keymap; whatever it is, the program does not get it.

The section keeps what the terminal shows, so the screen is still there after a
tab switch, also that of a full-screen program. The process keeps running
meanwhile. Removing the section or closing its tab ends the process, as
described in [Life of a session](#life-of-a-session).

After its process has exited, the section stays with its last screen. It cannot
be restarted; remove it and add another.
