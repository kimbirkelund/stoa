# Command-line client — Description

The client is a program that does one thing per call: it reads its arguments,
does the work, prints the result and exits with a code that tells how it went.
It is a way in for scripts and agents. The user interface of Stoa remains the
graphical one (C-2).

## The installed command

An installed Stoa has one command, `stoa`. It is a launcher, a small script that
ships with the app and looks at its first argument:

```
stoa <arguments>
├── first argument is workspaces, commands or run ──> run the client
└── anything else, or no argument ──────────────────> start the app with them
```

So `stoa workspaces list --json` runs the client and `stoa --workspace=work`
opens the app. Only the first argument counts: in
`stoa --background workspaces list` the app is started, and it refuses the
command (RSH-4).

When it starts the app on macOS and Linux, the launcher becomes the app, so the
command lasts as long as the app and gives its exit code. On Windows it starts
the app and returns at once, so the app's exit code is not passed on.

The launcher is in the `bin` directory of the app's resources, as `stoa` on
macOS and Linux and `stoa.cmd` on Windows (RCL-35). The directory holds nothing
else, so on `PATH` the app's own executable does not hide the launcher.

| Installed as        | Launcher                                               | To run it as `stoa`                                 |
| ------------------- | ------------------------------------------------------ | --------------------------------------------------- |
| macOS (dmg, zip)    | `Stoa.app/Contents/Resources/bin/stoa`                 | Make a symbolic link to it in a directory on `PATH` |
| Windows (installer) | `resources\bin\stoa.cmd` in the installation directory | Add the `resources\bin` directory to `PATH`         |
| Linux, deb          | `/opt/Stoa/resources/bin/stoa`, run by `/usr/bin/stoa` | Nothing to do (RCL-38)                              |
| Linux, AppImage     | None that can be run from outside the app              | Not possible from outside the app                   |

Inside a terminal section, `stoa` is on `PATH` with no setup (RPL-60), also in
an AppImage for as long as that app runs. In a development app it is the same
launcher, in `packaging/bin/` of the checkout (RCL-39). It runs the checkout's
build in `out/` with its Electron. An app that this launcher starts loads the
frontend from `out/frontend`, not from the development server, so build first
(`./build.ps1 -DoBuild`) to have it there and up to date.

On macOS, with the app in `/Applications`:

```sh
sudo mkdir -p /usr/local/bin
sudo ln -s /Applications/Stoa.app/Contents/Resources/bin/stoa /usr/local/bin/stoa
```

On Windows, the directory to add to `PATH` is
`%LOCALAPPDATA%\Programs\stoa\resources\bin` when Stoa is installed in the
default place. The installer does not change `PATH`. A symbolic link to
`stoa.cmd` does not work, because the script does not resolve it.

An AppImage has no command line outside the app, because it runs from a
temporary mount, so a launcher in it has no lasting path. On Linux, use the deb
for that.

## The grammar

```
workspaces list
workspaces create <name>
workspaces open <name> [--background] [--position=x,y] [-- <app arguments>]
workspaces close <name>
commands list -w <name> [--node <id>]
run <command-id> -w <name> [--node <id>] [--<param> <value> ...]
```

Every command also takes `--json`. Names are found ignoring casing, as when the
app opens a workspace (RWS-10).

An installed Stoa takes these after `stoa`. From a checkout,
`./build.ps1 -DoCli` runs the client with the arguments that follow it:

```pwsh
./build.ps1 -DoCli workspaces open work --background
./build.ps1 -DoCli commands list -w work --node sections-2
./build.ps1 -DoCli run sections.add -w work --node sections-2 --type terminal --json
```

Standard output holds only what the client prints; the output of a build goes to
standard error.

**Known limit:** at its prompt, PowerShell drops an unquoted `--` and splits
`--position=1,2` at the comma. Quote both there:

```pwsh
./build.ps1 -DoCli workspaces open work '--position=1,2' '--' --plugin-dir=dist
```

Through `pwsh -File`, a bare `--` is an error.

## Workspaces

`workspaces list` shows every stored workspace with its state, and needs no
running process:

| State          | Meaning                                                              |
| -------------- | -------------------------------------------------------------------- |
| `closed`       | No process holds the workspace                                       |
| `open`         | A process holds it and answers `ping`; the entry has its process id  |
| `unresponsive` | A process holds it but does not answer `ping` within 500 ms (RCE-18) |

A workspace whose endpoint cannot be used, because its path is too long or its
directory belongs to another user (RCE-4, RCE-6), shows as `closed`, as in the
launcher. Every other command that names it, except `workspaces create`, gives
`command-failed` with the reason as the message.

**Known limit:** the client knows a holder only by its endpoint. A process that
holds the workspace but refuses the connection, as a hung one can on macOS, or
whose socket file is missing, counts as no holder. So the workspace shows as
`closed`, other commands give `not-open`, and `workspaces open` starts an app
that cannot open it and ends in `start-failed`.

`workspaces create` only writes the file. Use `workspaces open` to open the
workspace.

`workspaces open` returns when the workspace is ready for commands, so a script
can run one on the next line:

```
workspaces open <name>
├── name not stored ────────> unknown-workspace; no app is started
├── endpoint not usable ────> command-failed; no app is started
├── open ───────────────────> ping until it answers ready, then window.focus,
│                             or nothing with --background
│                             ├── not ready within 30 seconds ──> unresponsive
│                             └── ends before it is ready ──> as closed, below
├── held, does not answer ──> unresponsive
└── closed ─────────────────> start the app, then ping until it answers ready
                              ├── within 30 seconds ──> done
                              └── else ───────────────> start-failed
```

The client resolves the name itself before it starts the app, because an app
that cannot open its workspace stays up and shows the launcher (RWS-4). The app
runs on after the client has exited, also after `start-failed`. The flags
`--background` (RSH-2) and `--position` (RSH-3), and everything after `--`, are
passed to the app. On a workspace that is open already, `--background` only
leaves out the focus, and the others have no effect.

`workspaces close` returns when the process no longer holds the workspace, which
is after its plugins have shut down (RCE-9).

## Commands

There is no verb per command, because the commands vary by workspace and by
node. `commands list` shows what there is, and `run` runs one.

`run` asks the workspace for the command's parameters and converts its flags to
them:

| Type      | Written as                                    | Sent as       |
| --------- | --------------------------------------------- | ------------- |
| `string`  | `--title Notes` or `--title=Notes`            | The text      |
| `number`  | `--width 600` or `--width=600`                | The number    |
| `boolean` | `--pinned`, `--pinned=true`, `--pinned=false` | True or false |

The next argument is the value of a flag unless it starts with `--` or is `-w`,
so `--width -1.5` works. Write a text that starts with `--` after a `=`, as in
`--title=--draft`.

A boolean takes no separate value, so `--pinned false` is wrong usage. A flag
that names no parameter is wrong usage too, and so are a `string` or `number`
flag without a value and a number that is empty or not finite. Everything else
is checked by the workspace, such as an argument that is missing (RCM-12). A
command or node that does not exist, or that do not fit together, gives the
workspace's own code, whatever flags are given.

**Known limit:** `-w`, `--node` and `--json` always belong to the client, so
`run` cannot set a parameter named `node` or `json`. No command has one.

## The output

With `--json`, standard output holds exactly one JSON value:

| Command                                 | Value                                                            |
| --------------------------------------- | ---------------------------------------------------------------- |
| `workspaces list`                       | An array of `{ "name", "state", "pid" }`; `pid` only when open   |
| `workspaces create`, `open` and `close` | The entry of that workspace, as in the list, as it is afterwards |
| `commands list`                         | An array of [definitions](../commands/description.md#a-command)  |
| `run`                                   | The answer of the command, `null` if it has none                 |
| Any, on an error                        | `{ "error": { "code", "message" } }`                             |

```
> workspaces list --json
[{"name":"home","state":"closed"},{"name":"work","state":"open","pid":4711}]
> run tabs.select -w home --node tabs-1 --child x --json
{"error":{"code":"not-open","message":"..."}}
```

Without `--json`, standard output holds short text for a person. Its wording may
change, so a script uses `--json`. On an error, a message for the person goes to
standard error, with and without `--json`.

## The codes

| Exit code | Meaning                    | Error codes                              |
| --------- | -------------------------- | ---------------------------------------- |
| 0         | Success                    | None                                     |
| 1         | The command failed         | Every error code that is not named below |
| 2         | Wrong usage                | `usage`                                  |
| 3         | The workspace is not open  | `not-open`                               |
| 4         | The workspace is not known | `unknown-workspace`                      |

An error that the workspace answers with keeps its
[code](../control-endpoint/description.md#the-protocol), such as `refused`. A
failure without a code of its own, such as a configuration directory that cannot
be read or written, is `command-failed`, the endpoint's general code. The client
adds these:

| Code                | Meaning                                                                             |
| ------------------- | ----------------------------------------------------------------------------------- |
| `usage`             | The arguments do not follow the grammar, or a flag does not fit the command         |
| `unknown-workspace` | No stored workspace has the name, or several differ only in casing from it          |
| `not-open`          | The workspace is stored, but no process holds it                                    |
| `invalid-name`      | The name breaks the rule for workspace names                                        |
| `name-taken`        | A workspace with the name to create exists already                                  |
| `start-failed`      | The started app did not become ready for commands in time                           |
| `unresponsive`      | The process that holds the workspace did not answer, become ready or let go in time |

## How it runs

The client is the Stoa executable itself, run as plain Node
(`ELECTRON_RUN_AS_NODE=1`) with the client's entry file. It opens no window and
needs no second runtime. Starting the app itself for this would give unreliable
output on Windows and an icon in the Dock for every call on macOS.

In an installed app, the `stoa` launcher does this for a client command. It
finds its own real location, on macOS and Linux also through symbolic links,
runs the app executable beside it with `ELECTRON_RUN_AS_NODE=1` and without
`NODE_OPTIONS`, and exits with the client's exit code. On macOS, running as Node
with `NODE_OPTIONS` set logs an error, so the launcher removes it. An app that
the client then starts does not get it either.

So the same executable given `workspaces`, `commands` or `run` _without_ being
run as Node is a mistake. The app then refuses to start (RSH-4).

To open a workspace, the client starts its own executable as an app. In
development that executable is plain Electron, which needs the path of the app
as its first argument. The environment variable `STOA_APP_PATH` carries it, and
`./build.ps1 -DoCli` sets it.

The started app gets the client's environment, with these differences:

| Variable                     | In the app | Because                                                                        |
| ---------------------------- | ---------- | ------------------------------------------------------------------------------ |
| `ELECTRON_RUN_AS_NODE`       | Removed    | The app would start as Node                                                    |
| `ELECTRON_RENDERER_URL`      | Removed    | A terminal section of a development app has it; the app would load that server |
| `ELECTRON_NO_ATTACH_CONSOLE` | `1`        | The app would write to the client's console on Windows                         |

## What it is _not_ responsible for

- What a command does and which there are — see
  [Commands](../commands/_index.md).
- The address and the protocol of a workspace's endpoint — see
  [Control endpoint](../control-endpoint/_index.md).
- What the app does when it opens or closes a workspace — see
  [Workspaces](../workspaces/_index.md).
