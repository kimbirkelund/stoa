# Workspace launcher — Requirements

Behavioral requirements for the launcher (feature code `WL`). Elaborates
[RWS-2](../workspaces/requirements.md). See [conventions](../../conventions.md)
for the ID scheme and [foundations](../../_index.md#foundations) for
`C-*`/`X-*`.

## Select

- **RWL-1 (event) — Select an existing workspace.** When the user selects a
  workspace by name from the launcher's list of existing workspaces, the system
  shall open that workspace, unless another process holds it (RWL-6).

## Workspaces open elsewhere

- **RWL-5 (state) — Mark on a workspace open elsewhere.** While the launcher
  lists a workspace that was open in another process when the list was made, the
  system shall mark its entry with a text that says that the workspace is open
  in another window, and that choosing it switches to that window and closes
  this one. A workspace is open in another process when its
  [control endpoint](../control-endpoint/_index.md) answers `ping` (RCE-15)
  within 500 ms.
- **RWL-6 (event) — Choosing a workspace open elsewhere.** When the user selects
  a workspace that another process holds, the system shall switch to the window
  of that process and quit the one that shows the launcher (RWS-7), also when
  the workspace became held after the list was made and its entry is not marked.
  If that process cannot be switched to, the workspace cannot be opened and the
  launcher stays (RWS-12).
- **RWL-7 (event) — Refresh on focus.** When the window that shows the launcher
  gains focus, the system shall make the list of existing workspaces and their
  marks again.

## Create

- **RWL-2 (event) — Create a new workspace.** When the user creates a workspace
  with a valid name, the system shall create a new empty workspace under that
  name, persist it (RWS-3), and open it.
- **RWL-8 (event) — Hold before persisting.** When the system creates a
  workspace whose name is valid and not a duplicate, it shall bind the
  workspace's [control endpoint](../control-endpoint/_index.md) before it writes
  the file. If the endpoint cannot be bound, the system shall write nothing; if
  another process holds it, the system shall switch to that process as for
  opening (RWS-7). If the write fails, the system shall release the endpoint.
- **RWL-3 (unwanted) — Duplicate name.** If the user creates a workspace with a
  name that already exists (compared case-insensitively), then the system shall
  inform the user and not overwrite the existing workspace.
- **RWL-4 (unwanted) — Invalid name.** If the user creates a workspace with a
  name that does not match the workspace-name pattern `^[a-zA-Z][a-zA-Z0-9_-]*$`
  (see [definitions](../../definitions.md)), then the system shall inform the
  user and not create a workspace.

## Open seeds (not yet specified)

- **Name-based management from the launcher** — renaming/deleting an existing
  workspace in the list (tracked also as a Workspaces seed).
