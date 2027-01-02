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
Opening a workspace: connect to its endpoint
├── ping answered ───────────────────────> window.focus to it, quit once it answers ok (RWS-7)
├── accepted, no answer within 500 ms ───> the workspace cannot be opened (RCE-18)
└── refused, or no socket: take the lock
    ├── lock free ───────────────────────> bind the endpoint; this process holds the workspace (RCE-8)
    └── lock taken for 500 ms ───────────> the workspace cannot be opened (RCE-18)
```

On Windows there is no lock: a named pipe can be bound by one process only.

A process that shows the launcher holds no workspace and has no endpoint. It
gets one when a workspace is opened or created in it.

A process that crashes on macOS or Linux leaves its socket file behind. Such a
**stale** socket refuses connections. That alone does not prove that its process
is dead: macOS also refuses connections to a process that hangs, once its queue
of connections is full. So a process also keeps a lock on the file `<name>.lock`
beside the socket for as long as it holds the workspace (RCE-25). The operating
system releases the lock when the process dies, so a crash never leaves a
workspace locked. A socket that refuses connections is taken over only by a
process that gets the lock. A named pipe on Windows disappears with its process
and needs no lock.

The lock also makes taking over exclusive: when several processes find the same
stale socket at once, one of them gets the lock, and none removes a socket that
another has just bound. On quit the socket file is removed. `<name>.lock` stays
on purpose: if it were removed, two processes could each lock a different file
at the same path.

A process that hangs is not taken over, because it may still have the workspace
open. The same goes for a process whose socket file was deleted, such as by a
cleanup of `/tmp`: the workspace cannot be opened elsewhere until that process
ends.

**Known limit:** if both the socket file and the lock file of a live process are
deleted, the workspace can be opened a second time.

A process that is quitting answers `ping` until its endpoint closes, but refuses
`window.focus` with the code `quitting`, because its window is closed or about
to close (RWS-16). The process that asked then stays (RWS-12).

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
< {"id":1,"ok":true,"result":{"workspace":"work","pid":4711,"protocol":1,"ready":true}}
> {"id":2,"command":"no.such","args":{}}
< {"id":2,"ok":false,"error":{"code":"unknown-command","message":"Unknown command: no.such"}}
```

A line that is not a valid request is answered with the code `invalid-request`
and the `id` `null`, and the connection stays open. A command that fails without
an error code of its own is answered with the code `command-failed`, and the
process keeps running.

The endpoint itself serves three requests. Any other name is looked up among the
[commands](../commands/_index.md) at the time of the request, so a command that
is registered later is found too.

| Request         | Effect                                                                                      |
| --------------- | ------------------------------------------------------------------------------------------- |
| `ping`          | None. Returns the workspace held, the process id, the protocol version and `ready`.         |
| `commands.list` | None. Returns the definitions of the commands, all or those for a given node.               |
| `commands.run`  | Runs a command by its id, on a node if the command takes one. Returns the command's result. |

The endpoint answers `ping` as soon as the process holds the workspace, which is
before its window shows anything. `ready` tells when the workbench in the window
listens and has its layout, and so when a
[window-only command](../commands/description.md#of-the-window-only) is carried
out and not answered with `timeout` or `not-shown` (RCE-30). It is `false` again
while the page reloads.

Two commands act on the process itself and are mostly requested by their own id:

| Command           | Effect                                                                                  |
| ----------------- | --------------------------------------------------------------------------------------- |
| `window.focus`    | Brings the window of the process to the front. Never opens one. Refused while quitting. |
| `workspace.close` | Closes the workspace, which quits the process (RWS-8), after the answer.                |

The error codes are:

| Code              | Meaning                                                                         |
| ----------------- | ------------------------------------------------------------------------------- |
| `invalid-request` | The line is not a valid request                                                 |
| `unknown-command` | There is no request or command of that name                                     |
| `invalid-args`    | The arguments do not match the parameters, or a node is missing or not expected |
| `unknown-node`    | There is no node with the given id                                              |
| `wrong-node-type` | The command does not apply to nodes of that type                                |
| `refused`         | The layout refused the operation; the message is the reason                     |
| `not-shown`       | The command acts in the window, which does not show the given node              |
| `timeout`         | The window did not answer in time                                               |
| `quitting`        | The process is quitting                                                         |
| `command-failed`  | The command failed without an error code of its own                             |

See [Commands](../commands/description.md#running) for when a command gives
which.

## What it is _not_ responsible for

- What a process does when the workspace it is opening is held, and what closing
  means — see [Workspaces](../workspaces/_index.md).
- Which commands there are and what they do — see
  [Commands](../commands/_index.md).
- Showing which workspaces are open elsewhere — see the
  [Workspace launcher](../workspace-launcher/_index.md).
- A command line. The [command-line client](../cli/_index.md) uses the endpoint
  like any other process.
