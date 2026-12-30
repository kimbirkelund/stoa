# Workspace launcher — Description

The **Workspace launcher** is the surface shown at startup when no workspace was
specified ([RWS-2](../workspaces/requirements.md)), and the fallback whenever a
requested workspace cannot be opened ([RWS-4](../workspaces/requirements.md)).
It is the single place from which a user reaches an open workspace by one of two
branches.

## The two branches

- **Select** — choose an existing workspace by name from the list and open it.
- **Create** — name a new, empty workspace; the system persists it as a text
  file in the config dir ([C-3](../../constraints.md)) and opens it.

Both operate over the workspaces the app stores by name
([RWS-3](../workspaces/requirements.md)) — there is no pick-a-file-from-disk
branch; the app owns where workspace files live.

## Workspaces open in another window

A workspace is open in at most one process
([RWS-6](../workspaces/requirements.md)). The launcher marks each workspace that
another process holds (RWL-5), with the text:

> Open in another window. Choosing it switches to that window and closes this
> one.

Choosing it does what the text says (RWL-6). The launcher makes its list again
whenever its window gains focus (RWL-7), so the marks are up to date when the
user returns to it. In between, a workspace can be opened elsewhere without its
entry being marked; choosing it then has the same effect.

## Mental model

```
Launcher (no workspace open)
├── select, open elsewhere ──> focus that window, quit this process (RWL-6)
├── select existing ──┐
└── create new ───────┴──> open workspace ──> Projects shows tabs (RPJ-1)
```

Unless the workspace is open elsewhere, both branches end in the same place: a
workspace is open and the Projects feature takes over. If a branch fails (e.g.
the selected workspace is unopenable, RWS-4, or a create name already exists,
RWL-3) the launcher stays visible and unchanged.

## Scope

In scope: selecting an existing workspace and creating an empty one. **Out of
scope** (open seeds): adding/removing projects and activating/deactivating them
(Workspace composition), and renaming/deleting stored workspaces (name-based
management). A freshly created workspace is empty.

## Conventions

Honors GUI-only (C-2), full keyboard navigability (X-1), mouse support (X-2),
and human-readable, version-control-friendly workspace storage (C-3).
