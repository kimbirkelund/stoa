# Control endpoint — Requirements

Behavioral requirements for the control endpoint (feature code `CE`). See
[conventions](../../conventions.md) for the ID scheme and
[foundations](../../_index.md#foundations) for `C-*`/`X-*`. Terms are defined in
[description](description.md).

## Holding the endpoint

- **RCE-1 (state) — Endpoint of a held workspace.** While a process holds a
  workspace, the system shall listen on the endpoint of that workspace in that
  process. A process that holds no workspace shall have no endpoint.
- **RCE-2 (ubiquitous) — The endpoint is the lock.** The system shall take a
  process to hold a workspace when that process has bound the workspace's
  endpoint, and shall keep no other record of which process holds it. The lock
  of RCE-25 tells only that a process holds the workspace, not which.
- **RCE-25 (state) — Lock of the holder.** While a process holds a workspace on
  macOS or Linux, the system shall keep a lock on the file `<name>.lock` in the
  directory of the socket, which the operating system releases when the process
  ends in any way. Only the process that has the lock shall bind, replace or
  remove the socket of that workspace.

## Address

- **RCE-3 (ubiquitous) — Address.** The system shall derive the address of an
  endpoint from the configuration directory, the workspace name and the platform
  alone: `/tmp/stoa-<h>/<name>.sock` on macOS and Linux, and
  `\\.\pipe\stoa-<h>-<name>` on Windows, where `<h>` is the first 8 hexadecimal
  digits of the SHA-256 of the resolved configuration directory and `<name>` is
  the workspace name in lower case.
- **RCE-23 (ubiquitous) — Resolved configuration directory.** The system shall
  take as the resolved configuration directory its real path, with symbolic
  links followed. For a directory that does not exist yet, it shall take the
  real path of the nearest existing parent, followed by the rest of the path.
- **RCE-4 (unwanted) — Address too long.** If a workspace name makes the path of
  the socket longer than the platform allows, then the system shall not open the
  workspace, with an error that says that the path is too long.

## Access

- **RCE-5 (event) — Private directory.** When the system uses the directory of a
  Unix socket, it shall create it with mode `0700` if it does not exist, and set
  the mode to `0700` if it exists, belongs to the same user and has another
  mode.
- **RCE-6 (unwanted) — Directory of another user.** If the directory of a Unix
  socket is owned by another user, then the system shall refuse to use it and
  shall not open the workspace.

## Taking over and letting go

- **RCE-7 (unwanted) — Address held by a live process.** If the address is in
  use and the process that listens there answers `ping` within 500 ms, then the
  system shall leave the endpoint to that process and take the workspace as held
  (RWS-7).
- **RCE-18 (unwanted) — Holder that does not answer.** If another process has
  the endpoint or its lock (RCE-25) but does not answer `ping` within 500 ms,
  whether the connection is accepted, refused or finds no socket file, then the
  system shall not take the endpoint over, and shall treat the workspace as one
  that cannot be opened (RWS-4), without quitting.
- **RCE-8 (unwanted) — Stale socket.** If a connection to a Unix socket is
  refused and no process has the lock of the workspace (RCE-25), then the system
  shall replace the socket with its own.
- **RCE-22 (ubiquitous) — Exclusive takeover.** When several processes open the
  same workspace at once, the system shall let at most one of them end up
  holding it, and shall never remove the socket of a live process.
- **RCE-9 (event) — Endpoint gone after quit.** When a process that holds a
  workspace quits, the system shall close the endpoint and remove its socket
  file before the process ends.

## Protocol

- **RCE-10 (ubiquitous) — Requests and responses.** The endpoint shall speak
  newline-delimited JSON, in which a request is `{ "id", "command", "args" }`.
- **RCE-11 (event) — Success.** When a request succeeds, the endpoint shall
  answer `{ "id", "ok": true, "result" }` with the `id` of the request.
- **RCE-12 (unwanted) — Failure.** If a request fails, then the endpoint shall
  answer `{ "id", "ok": false, "error": { "code", "message" } }` with the `id`
  of the request.
- **RCE-13 (ubiquitous) — Several requests.** The endpoint shall accept several
  requests on one connection.
- **RCE-14 (unwanted) — Unknown command.** If a request names neither a request
  that the endpoint serves itself (RCE-26) nor a registered command (RCM-2),
  then the endpoint shall answer with the error code `unknown-command`.
- **RCE-24 (unwanted) — Failed command.** If a command fails without an error
  code of its own, then the endpoint shall answer with the error code
  `command-failed`, and the process shall keep running.
- **RCE-19 (unwanted) — Invalid request.** If the endpoint receives a line that
  is not a valid request, then it shall answer with the error code
  `invalid-request` and the `id` `null`, and keep the connection open.
- **RCE-27 (ubiquitous) — Error codes.** The endpoint shall use only these error
  codes: `invalid-request`, `unknown-command`, `invalid-args`, `unknown-node`,
  `wrong-node-type`, `refused`, `not-shown`, `timeout`, `quitting` and
  `command-failed`.

## Requests and commands

- **RCE-26 (ubiquitous) — Requests of the protocol.** The endpoint shall serve
  `ping`, `commands.list` and `commands.run` itself, and shall look up any other
  name among the registered [commands](../commands/requirements.md) at the time
  of the request.
- **RCE-28 (event) — `commands.list`.** When the endpoint receives
  `commands.list` with the arguments `{ "node"? }`, it shall return the
  definitions of the commands (RCM-5, RCM-6).
- **RCE-29 (event) — `commands.run`.** When the endpoint receives `commands.run`
  with the arguments `{ "command", "node"?, "args" }`, the system shall run that
  command and return its result (RCM-7).
- **RCE-15 (event) — `ping`.** When the endpoint receives `ping`, it shall
  return `{ "workspace", "pid", "protocol", "ready" }`: the name of the
  workspace held, as it is stored, the id of the process, the protocol version,
  which is `1`, and whether the window is ready for commands (RCE-30).
- **RCE-30 (state) — Ready for commands.** While the workbench in the window of
  the process listens for commands and has its layout, `ready` in the answer to
  `ping` shall be `true`, so that a window-only command is carried out and not
  answered with `timeout` or `not-shown`. Before that, and while the page
  reloads until both hold again, it shall be `false`.
- **RCE-16 (event) — `window.focus`.** When the endpoint receives
  `window.focus`, the system shall bring the window of the process to the front,
  showing it if it is hidden or minimized, and then answer that the request
  succeeded.
- **RCE-20 (unwanted) — `window.focus` without a window.** If the endpoint
  receives `window.focus` while the process has no window, then the system shall
  open none. Before the window of the process (RWS-15) is there, it shall answer
  once it has brought that window to the front (RCE-16). Once the window has
  closed, the process is quitting (RWS-16), and RCE-21 applies.
- **RCE-21 (state) — `window.focus` while quitting.** While the process is
  quitting, the endpoint shall answer `window.focus` with the error code
  `quitting`, and the system shall open no window (RPL-29). The endpoint shall
  still answer `ping` until it closes.
- **RCE-17 (event) — `workspace.close`.** When the endpoint receives
  `workspace.close`, it shall answer the request and the system shall then close
  the workspace (RWS-8).
