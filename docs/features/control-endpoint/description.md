# Control endpoint — Description

Each running Stoa process holds at most one workspace, and at most one process
holds a given workspace ([RWS-5, RWS-6](../workspaces/requirements.md)). The
process that holds a workspace listens on that workspace's **control endpoint**:
a Unix domain socket on macOS and Linux, a named pipe on Windows.

## The endpoint is the lock

A process holds a workspace when it has bound the workspace's endpoint. There is
no pid file or other record beside it: a workspace is open when its endpoint
accepts a connection and answers `ping`.

```
Opening a workspace: bind its endpoint
├── bound ───────────────────────────────> this process holds the workspace
└── address in use: connect to it
    ├── connection refused (stale) ──────> take the address over (RCE-8, RCE-22)
    ├── ping answered ───────────────────> window.focus to it, quit once it answers ok (RWS-7)
    └── no answer within 500 ms ─────────> the workspace cannot be opened (RCE-18)
```

A process that shows the launcher holds no workspace and has no endpoint. It
gets one when a workspace is opened or created in it.

A process that crashes on macOS or Linux leaves its socket file behind. Such a
**stale** socket refuses connections, which is how the next process knows that
it can take the address over. A named pipe on Windows disappears with its
process.

Several processes can find the same stale socket at once. Taking over is
therefore exclusive: at most one of them ends up holding the workspace, and none
removes a socket that another has just bound.

A process that hangs still accepts connections but does not answer. Its endpoint
is not taken over, because the process may still have the workspace open.

A process that is quitting answers `ping` until its endpoint closes, but refuses
`window.focus` with the code `quitting`, because it opens no new window. The
process that asked then stays (RWS-12).

## The address

The address is a pure function of the configuration directory, the workspace
name and the platform, so any process can compute it:

| Platform     | Address                     |
| ------------ | --------------------------- |
| macOS, Linux | `/tmp/stoa-<h>/<name>.sock` |
| Windows      | `\\.\pipe\stoa-<h>-<name>`  |

- `<h>` is the first 8 hexadecimal digits of the SHA-256 of the resolved
  configuration directory. It keeps processes with different configuration
  directories, such as those of tests, apart. Resolved means the real path, with
  symbolic links followed, so that one directory has one address. If the
  directory does not exist yet, its nearest existing parent is resolved instead
  (RCE-23).
- `<name>` is the workspace name in lower case, because names are unique
  ignoring casing.

The socket is under `/tmp` and not the temporary directory of the platform,
because that path is long on macOS and the path of a Unix socket is limited to
about 100 bytes.

## Who may use it

Any process of the same user may use the endpoint, with the same trust as the
user's own session. On macOS and Linux the directory of the socket is open to
its owner only, and a directory that belongs to another user is refused.

## The protocol

Protocol version 1 is newline-delimited JSON: each request and each response is
one JSON object on one line. A connection may carry several requests; `id` tells
which request a response answers.

```
> {"id":1,"command":"ping","args":{}}
< {"id":1,"ok":true,"result":{"workspace":"work","pid":4711,"protocol":1}}
> {"id":2,"command":"no.such","args":{}}
< {"id":2,"ok":false,"error":{"code":"unknown-command","message":"Unknown command: no.such"}}
```

A line that is not a valid request is answered with the code `invalid-request`
and the `id` `null`, and the connection stays open.

| Command           | Effect                                                                                                     |
| ----------------- | ---------------------------------------------------------------------------------------------------------- |
| `ping`            | None. Returns the workspace held, the process id and the protocol version.                                 |
| `window.focus`    | Brings the window of the process to the front, and opens one first if it has none. Refused while quitting. |
| `workspace.close` | Closes the workspace, which quits the process (RWS-8), after the answer.                                   |

## What it is _not_ responsible for

- What a process does when the workspace it is opening is held, and what closing
  means — see [Workspaces](../workspaces/_index.md).
- Showing which workspaces are open elsewhere — see the
  [Workspace launcher](../workspace-launcher/_index.md).
- A command line. The endpoint is for other processes; the user interface
  remains graphical (C-2).
