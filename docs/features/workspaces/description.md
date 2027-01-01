# Workspaces — Description

The **Workspaces** feature governs the lifecycle of a
[workspace](../../definitions.md) at the application level — independent of what
any individual workspace or project contains.

## What it is responsible for

- **Startup resolution** — deciding whether to open a workspace directly from a
  command-line workspace **name** (RWS-1) or present the launcher when none is
  specified (RWS-2).
- **Storage** — persisting workspaces in the app-managed configuration
  directory, each under a unique name, available across restarts (RWS-3). The
  launcher lists these existing workspaces for selection.
- **Failure handling** — degrading gracefully to the launcher when a requested
  workspace cannot be opened (RWS-4).

- **One process per workspace** — each process holds at most one workspace, and
  no two processes hold the same one (RWS-5, RWS-6). A crash therefore takes
  down one workspace only. Opening a workspace that is already open switches to
  its window and ends the process that asked (RWS-7), but only once the holder
  has confirmed the switch, so that the user is never left without a window
  (RWS-12). The window of a process that holds a workspace shows that workspace
  (RWS-11).
- **One window per process** — a process opens at most one window (RWS-15), and
  closing it quits the process on every platform (RWS-16), also on macOS, where
  an app usually stays in the Dock: a process without a window would hold its
  workspace unseen.
- **Closing** — closing a workspace quits its process (RWS-8).
- **Name resolution** — a name is checked against the name rule before any file
  is read, and matched to the stored workspaces ignoring casing, an exact match
  first (RWS-9, RWS-10).

## What it is _not_ responsible for

- How processes find and reach each other — see the
  [Control endpoint](../control-endpoint/_index.md) feature.

- The launcher's branch behavior (select / create) — that is the
  [Workspace launcher](../workspace-launcher/_index.md) feature, which
  elaborates RWS-2.
- The contents of a workspace's projects — see the
  [Projects](../projects/_index.md) feature and the feature areas hosted inside
  a project tab.
- Workspace composition (creating, adding/removing/activating projects) beyond
  the launcher's create entry point — tracked as an open seed.

## Mental model

```
Startup
├── workspace name on command line ──> open that named workspace (RWS-1)
└── none given ─────────────────────> launcher (RWS-2)
                                         └─ fallback when open fails (RWS-4)
opening a workspace, either way
├── free ───────────────────> this process holds it (RWS-6)
└── held by another process ─> focus that window, quit this process (RWS-7)
all workspaces persist by name in the config dir (RWS-3)
closing the window quits the process (RWS-16)
```

## Conventions

Honors GUI-only (C-2), full keyboard navigability (X-1), and
version-control-friendly workspace storage (C-3).
