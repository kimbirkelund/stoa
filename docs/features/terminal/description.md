# Terminal — Description

A **session** is one process running on its own pseudo-terminal. The process sees a real terminal,
so interactive shells and full-screen programs behave as they do in any terminal emulator.

## Terms

- **Creator.** The window that started the session. It alone receives the session's output
  and exit.
- **Session id.** The name the creator gives the session when starting it. The creator chooses it, so
  that it can listen for the session's output before the process starts and miss none of it.
- **Size.** The width and height of the pseudo-terminal, in columns and rows of characters.

## Starting a session

| Field             | Meaning                                                              |
| ----------------- | -------------------------------------------------------------------- |
| Session id        | Identifies the session; not in use by another running session.       |
| Command           | The program to run. Any program, not only a shell.                   |
| Arguments         | Optional; none by default.                                           |
| Working directory | Optional; the user's home directory by default.                      |
| Environment       | Optional; the application's own environment by default.              |
| Size              | Columns and rows. Each is at least 1; a smaller value is taken as 1. |

## Life of a session

A session runs from a successful start until its process exits, by itself or because it was killed.
Its id is then free to be used again. Input, resizing and killing have no effect on a session that is
not running, since a process can exit at any moment, also just before such a request arrives.

Ending a session, by killing it, closing its window or quitting, first asks the process to end, so that
a shell can save its history. A process that is still there after a grace period of 2 seconds is
forced. On Windows a process cannot be asked: its terminal is closed, and it is terminated.

A process that cannot be forced, such as one of another user, has its terminal closed, which most
processes take as a reason to end. One that stays nevertheless does not stop the application from
quitting, which takes about 4 seconds then.

Apart from such a process, a session ends at the latest when its creator is closed or the application
quits, so its own process is not left behind. Processes started by that process can be; see the
[open seeds](requirements.md#open-seeds-not-yet-specified).

Output is passed on as it arrives and is not kept: output from before the creator listened cannot be
asked for again.
