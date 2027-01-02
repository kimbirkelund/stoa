# Command-line client — Requirements

Behavioral requirements for the command-line client (feature code `CL`). See
[conventions](../../conventions.md) for the ID scheme and
[foundations](../../_index.md#foundations) for `C-*`/`X-*`. Terms are defined in
[description](description.md).

## Running the client

- **RCL-1 (ubiquitous) — The executable as Node.** The client shall be the Stoa
  executable run as plain Node. It shall open no window, and shall exit when its
  command is done.
- **RCL-2 (event) — From a checkout.** When `./build.ps1 -DoCli <arguments>` is
  run, the system shall run the client of the checkout with those arguments,
  `-w` among them, and exit with the client's exit code. Standard output shall
  hold only the output of the client; the output of a build shall go to standard
  error. PowerShell limits how two arguments can be written: at its prompt it
  drops an unquoted `--` and splits `--position=1,2`, so they are written `'--'`
  and `'--position=1,2'`, and through `pwsh -File` a bare `--` is an error. The
  client shall run in the directory of the caller, so that relative paths after
  `--` resolve there.

## Installed command

- **RCL-35 (ubiquitous) — Launcher in the package.** The packaged app shall hold
  a launcher in the `bin` directory of its resources: `stoa` on macOS and Linux,
  as in `Stoa.app/Contents/Resources/bin/stoa`, and `stoa.cmd` on Windows. An
  AppImage has no command line outside the app: it runs from a temporary mount,
  so its launcher has no lasting path.
- **RCL-36 (event) — Launcher, client command.** When the launcher is run with
  `workspaces`, `commands` or `run` as its first argument, on macOS and Linux
  also through a symbolic link, it shall run the client (RCL-1) with all its
  arguments, with `NODE_OPTIONS` unset, and shall exit with the client's exit
  code.
- **RCL-37 (event) — Launcher, anything else.** When the launcher is run with no
  argument, or with another first argument, it shall start the app with the
  arguments that it was given.
- **RCL-38 (optional) — deb.** Where Stoa is installed from the deb,
  `/usr/bin/stoa` shall resolve, through symbolic links, to the launcher, and
  removing the package shall remove it.
- **RCL-39 (optional) — Launcher in a checkout.** Where the launcher is run from
  `packaging/bin` of a checkout, it shall run the client and the app of the
  checkout's build in `out/` with the checkout's Electron, and with
  `ELECTRON_RENDERER_URL` unset.

## Grammar

- **RCL-3 (ubiquitous) — Commands of the client.** The client shall accept these
  commands, each also with `--json`:
  - `workspaces list`
  - `workspaces create <name>`
  - `workspaces open <name> [--background] [--position=x,y] [-- <app arguments>]`
  - `workspaces close <name>`
  - `commands list -w <name> [--node <id>]`
  - `run <command-id> -w <name> [--node <id>] [--<param> <value> ...]`
- **RCL-4 (unwanted) — Wrong usage.** If the arguments do not follow the grammar
  (RCL-3), then the client shall do nothing else than report the error code
  `usage`. This includes an option that is given more than once, and
  `--node=<id>`, because `-w` and `--node` shall take their value only from the
  next argument. If a flag of `run` for a parameter is given more than once,
  then the client shall report `usage` too, after the checks of RCL-34.

## Output

- **RCL-5 (optional) — JSON.** Where `--json` is given, the client shall write
  exactly one JSON value to standard output: the result, or on an error
  `{ "error": { "code", "message" } }`.
- **RCL-6 (optional) — Text.** Where `--json` is not given, the client shall
  write the result to standard output as short text for a person.
- **RCL-7 (unwanted) — Message on an error.** If a command ends in an error,
  then the client shall write a message for a person to standard error, with and
  without `--json`.

## Exit codes and error codes

- **RCL-8 (ubiquitous) — Exit codes.** The client shall exit with 0 on success,
  2 on the error code `usage`, 3 on `not-open`, 4 on `unknown-workspace` and 1
  on every other error code.
- **RCL-9 (ubiquitous) — Error codes.** The client shall use only the error
  codes `usage`, `unknown-workspace`, `not-open`, `invalid-name`, `name-taken`,
  `start-failed` and `unresponsive`, beside those of the endpoint (RCE-27).
- **RCL-33 (unwanted) — Unexpected failure.** If a command fails for a reason
  that has no error code of its own, such as a configuration directory that
  cannot be read or written, then the client shall report the endpoint's general
  error code, `command-failed`. If a command other than `workspaces list` and
  `workspaces create` names a stored workspace whose endpoint cannot be used
  (RCE-4, RCE-6), then the client shall report `command-failed` with the error
  of the address as the message, and `workspaces open` shall start no app.
- **RCL-10 (unwanted) — Error from the endpoint.** If the endpoint answers with
  an error, then the client shall report the code and the message of that
  answer.

## Finding the workspace

- **RCL-11 (event) — Name ignoring casing.** When a command other than
  `workspaces create` names a workspace, the client shall find the stored
  workspace as the app does (RWS-10).
- **RCL-12 (unwanted) — Invalid name.** If a command names a workspace by a name
  that does not match the workspace-name pattern (see
  [definitions](../../definitions.md)), then the client shall report the error
  code `invalid-name`.
- **RCL-13 (unwanted) — Unknown workspace.** If a command other than
  `workspaces create` names a workspace that cannot be found (RCL-11), then the
  client shall report the error code `unknown-workspace`, and shall start no
  app.
- **RCL-14 (unwanted) — Workspace not open.** If `workspaces close`,
  `commands list` or `run` names a stored workspace that no process holds, and
  whose endpoint can be used (RCL-33), then the client shall report the error
  code `not-open`.
- **RCL-15 (unwanted) — Holder that does not answer.** If a command other than
  `workspaces list` and `workspaces create` names a workspace whose holder does
  not answer `ping` (RCE-18), or the holder drops the connection or does not
  answer a request in time (RCL-32), then the client shall report the error code
  `unresponsive`. This holds for a holder whose endpoint accepts the connection.
  One that refuses it, or whose socket file is missing, counts as no holder.
  While `workspaces open` waits for `ready`, RCL-20 and RCL-21 apply instead.

## Workspaces

- **RCL-16 (event) — `workspaces list`.** When `workspaces list` is run, the
  client shall give for every stored workspace its `name`, its `state` and, when
  it is open, the `pid` of the process that holds it. The `state` shall be
  `closed` when no process holds the workspace, `open` when its holder answers
  `ping`, and `unresponsive` when its holder accepts the connection but does not
  answer (RCE-18). A holder counts as none in the cases of RCL-15. A workspace
  whose endpoint cannot be used, because its path is too long (RCE-4) or its
  directory belongs to another user (RCE-6), shall be `closed`. The command
  shall need no running process.
- **RCL-17 (event) — `workspaces create`.** When `workspaces create` is run with
  a valid name that is not taken, the client shall store a new empty workspace
  under that name (RWS-3), and shall not open it.
- **RCL-18 (unwanted) — Name taken.** If `workspaces create` is run with a name
  that exists already, compared case-insensitively, then the client shall report
  the error code `name-taken` and leave the stored workspace as it is.
- **RCL-19 (event) — `workspaces open`, closed.** When `workspaces open` names a
  workspace that no process holds, and whose endpoint can be used (RCL-33), the
  client shall start the app with that workspace (RWS-1), and shall succeed once
  the endpoint of that workspace answers `ping` with `ready` true (RCE-30). The
  app shall keep running after the client has exited.
- **RCL-20 (unwanted) — Start failed.** If the endpoint does not answer so
  within 30 seconds after the app was started, then the client shall report the
  error code `start-failed`, and shall leave the app that it started running.
- **RCL-21 (event) — `workspaces open`, open.** When `workspaces open` names a
  workspace that is open, the client shall start no app. It shall wait until the
  endpoint answers `ping` with `ready` true (RCE-30), and then send
  `window.focus` (RCE-16), or nothing when `--background` is given. If `ready`
  is not true within 30 seconds, then the client shall report the error code
  `unresponsive`. If the holder ends before `ready` is true, then the client
  shall go on as for a workspace that no process holds (RCL-19), with a new
  limit of 30 seconds (RCL-20).
- **RCL-22 (event) — Arguments of the app.** When the client starts the app, it
  shall pass on `--background` (RSH-2) and `--position` (RSH-3) as given, and
  then the arguments after `--`, unchanged and in order.
- **RCL-23 (event) — Environment of the app.** When the client starts the app,
  it shall give the app its own environment without `ELECTRON_RUN_AS_NODE` and
  `ELECTRON_RENDERER_URL`, and with `ELECTRON_NO_ATTACH_CONSOLE` set to `1`.
- **RCL-24 (optional) — App path.** Where the environment variable
  `STOA_APP_PATH` is set, the client shall pass its value to the app that it
  starts as the first argument.
- **RCL-25 (event) — `workspaces close`.** When `workspaces close` names an open
  workspace, the client shall send `workspace.close` (RCE-17) and shall succeed
  once the endpoint of the workspace is gone.
- **RCL-26 (unwanted) — Not closed in time.** If the endpoint is still there 10
  seconds after the request of RCL-25, then the client shall report the error
  code `unresponsive`.
- **RCL-27 (event) — Result of a change.** When `workspaces create`,
  `workspaces open` or `workspaces close` succeeds, the client shall give the
  entry of that workspace, as `workspaces list` does (RCL-16), as it is
  afterwards.

## Commands of a workspace

- **RCL-28 (event) — `commands list`.** When `commands list` is run, the client
  shall give the definitions of the commands of the workspace (RCM-5), or with
  `--node` of those that can be run on that node (RCM-6).
- **RCL-29 (event) — `run`.** When `run` is run, the client shall run the
  command with the given id, on the node of `--node` if one is given, with the
  arguments of RCL-30 (RCM-7), and shall give the command's answer.
- **RCL-30 (event) — Flags to arguments.** When `run` is given flags for
  parameters, the client shall convert each to the type that the command
  declares for the parameter of that name (RCM-1): a `string` as the text given,
  a `number` parsed from it, and a `boolean` as true for `--<param>` and
  `--<param>=true` and as false for `--<param>=false`. For every type it shall
  accept `--<param>=<value>`. For a flag without `=`, the client shall take the
  next argument as its value, such as `-1.5` in `--width -1.5`, unless that
  argument starts with `--` or is `-w`. A text that starts with `--` is
  therefore written `--<param>=<value>`. `-w`, `--node` and `--json` shall
  always be the client's own, so `run` cannot give a parameter named `node` or
  `json`.
- **RCL-31 (unwanted) — Flag that does not fit.** If a flag of `run` names no
  parameter of the command, a flag for a `string` or a `number` has no value, or
  a value cannot be converted to the parameter's type, such as an empty or
  non-finite number, then the client shall report the error code `usage` and not
  run the command.
- **RCL-34 (unwanted) — Command that cannot be run there.** If `run` names a
  command that is not registered, a node that does not exist or a node of the
  wrong type, then the client shall report the endpoint's code,
  `unknown-command`, `unknown-node` or `wrong-node-type` (RCM-9, RCM-10,
  RCM-11), whatever flags are given.
- **RCL-32 (ubiquitous) — Time for an answer.** The client shall wait 10 seconds
  for the answer to `commands.run`, so that the endpoint's own `timeout`
  (RCM-28) arrives first, and 5 seconds for the answer to `commands.list`,
  `window.focus` and `workspace.close`.
