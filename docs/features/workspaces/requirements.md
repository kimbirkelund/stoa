# Workspaces — Requirements

Application-level workspace lifecycle (feature code `WS`): how a workspace is
resolved at startup, tracked across runs, and handled when it cannot be opened.

See [conventions](../../conventions.md) for the ID scheme and
[foundations](../../_index.md#foundations) for `C-*`/`X-*`. The launcher RWS-2
presents is elaborated by the
[Workspace launcher](../workspace-launcher/_index.md) feature (`RWL-*`).

## Resolving a workspace at startup

- **RWS-1 (event) — Open workspace by name from command line.** When the system
  is started with a workspace **name** as a command-line argument
  (`--workspace=<name>`), the system shall open the workspace stored under that
  name, unless another process holds it (RWS-7).
- **RWS-2 (event) — Workspace launcher.** When the system is started without a
  workspace specified, the system shall present a workspace launcher offering
  (a) the existing workspaces to select from, and (b) creating a new workspace.

## One process per workspace

- **RWS-5 (ubiquitous) — One workspace per process.** Each running process of
  the system shall hold at most one workspace: the one that is open in it.
- **RWS-6 (ubiquitous) — One process per workspace.** The system shall let at
  most one process at a time hold a given workspace. A process holds a workspace
  when it has bound the workspace's
  [control endpoint](../control-endpoint/_index.md) (RCE-2).
- **RWS-7 (event) — Opening a held workspace.** When a workspace that another
  process holds is to be opened, whether named on the command line or chosen or
  created in the launcher (RWL-8), the system shall ask that process to bring
  its window to the front (RCE-16). When that process answers that it did, the
  system shall quit the process that was to open the workspace, with exit code
  0, without opening the workspace a second time.
- **RWS-12 (unwanted) — Holder cannot be switched to.** If the process that
  holds the workspace answers the request of RWS-7 with an error, drops the
  connection or does not answer within 5 seconds, then the system shall not quit
  the process that was to open the workspace, and shall treat the workspace as
  one that cannot be opened (RWS-4). A holder that does not answer `ping` is
  treated the same (RCE-18).
- **RWS-11 (state) — The window shows the held workspace.** While a process
  holds a workspace, its window shall show that workspace and not the launcher.
- **RWS-13 (unwanted) — Release after a failed open.** If opening a workspace
  fails after its control endpoint was bound, such as when its file is corrupt
  or cannot be read, then the system shall release the endpoint, so that the
  process no longer holds the workspace.

## One window per process

- **RWS-15 (ubiquitous) — One window.** Each process of the system shall open at
  most one window in its lifetime: it shall open that window once it has
  started, unless it quits first (RWS-7, RPL-29), and shall open neither a
  second window nor another after that one has closed.
- **RWS-16 (event) — Closing the window quits.** When the window of a process
  closes, the system shall quit that process, on every platform and whether it
  holds a workspace or shows the launcher, in the same way as any other quit:
  plugins shut down first (RPL-19), and the control endpoint of a held workspace
  is gone afterwards (RCE-9).

## Closing a workspace

- **RWS-8 (event) — Close is quit.** When a workspace is closed, the system
  shall quit the process that holds it, in the same way as any other quit:
  plugins shut down first (RPL-19), and the control endpoint is gone afterwards
  (RCE-9).

## Resolving a name

- **RWS-9 (unwanted) — Invalid name on open.** If a workspace is to be opened by
  a name that does not match the workspace-name pattern (see
  [definitions](../../definitions.md)), then the system shall refuse the name
  before it reads any file, and treat the workspace as one that cannot be opened
  (RWS-4).
- **RWS-10 (event) — Name ignoring casing.** When a workspace is opened by name,
  the system shall find the stored workspace by comparing names
  case-insensitively. If several stored names differ only in casing, the one
  that matches exactly shall win. If none matches, or several match and none
  exactly, the workspace cannot be opened (RWS-4).
- **RWS-14 (ubiquitous) — One workspace for holding.** The system shall treat
  stored names that differ only in casing as one workspace for holding, because
  they share one control endpoint (RCE-3). While a process holds `work`, opening
  `Work` switches to the window that holds `work` (RWS-7), and the launcher
  marks both (RWL-5).

## Storage

- **RWS-3 (ubiquitous) — Persist workspaces by name.** The system shall store
  workspaces persistently in its application-managed configuration directory
  (C-3), each identified by a unique name (compared case-insensitively; see
  [definitions](../../definitions.md)), such that they remain available across
  restarts.

## Failure handling

- **RWS-4 (unwanted) — Unopenable workspace.** If a specified workspace (named
  on the command line, or selected in the launcher) cannot be opened (missing,
  corrupt, invalid, or held by a process that cannot be switched to, RWS-12),
  then the system shall inform the user and continue as if no workspace had been
  specified.

## Open seeds (not yet specified)

To be elaborated as feature work proceeds:

- **Workspace composition** — adding/removing projects, activating/deactivating
  projects (creation is RWS-2b, elaborated in the Workspace launcher feature).
- **Name-based management** — renaming and deleting stored workspaces.
- **In-workspace vs. side-stored data** — what is committed (C-3) vs. stored
  locally (e.g. agent conversations).
