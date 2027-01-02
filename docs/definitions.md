# Definitions

Shared domain vocabulary used across all features.

- **Workspace.** A named set of projects (folders/repositories) that together
  constitute one instance of the system. Identified by a **unique name** within
  the application's configuration directory, where the system stores it as a
  human-readable text file (see [C-3](constraints.md)). A workspace consists of
  a number of projects, each either **active** or **inactive**.
  - **Workspace name.** Matches `^[a-zA-Z][a-zA-Z0-9_-]*$` (a letter, then
    letters, digits, hyphens, or underscores). Unique **case-insensitively** —
    `Work` and `work` denote the same workspace — though the entered casing is
    preserved for display. Examples: `personal`, `work`, `project-name`,
    `company_name`.
  - **Held workspace.** A workspace that is open in a running process. At most
    one process holds a given workspace, and a process holds at most one (see
    [Workspaces](features/workspaces/requirements.md#one-process-per-workspace)).
- **Control endpoint.** The local address on which the process that holds a
  workspace accepts requests from other processes (see
  [Control endpoint](features/control-endpoint/_index.md)).
- **Command.** A named action of an open workspace, with a description, declared
  parameters and a scope, that other processes can list and run through the
  control endpoint (see [Commands](features/commands/_index.md)).
- **Project.** A folder, with associated settings stored in the workspace, plus
  associated agent conversations and other dev-workflow data (TBD). A project is
  **active** when open as a tab and **inactive** otherwise.
- **Backend.** The app's process that runs outside the window, also called the
  backend process. Electron calls it the main process.
- **Frontend.** The process of a window and the code that runs in it, also
  called the frontend process. Electron calls it the renderer process.
- **Platform.** What plugins are built against: the package `@stoa/plugin-api`
  (see [Architecture](architecture.md)).
- **Plugin.** A manifest with an optional backend and an optional frontend,
  built against the platform. It adds functionality to the app, such as a
  section type (see [Plugins](features/plugins/description.md)).
  - **Built-in plugin.** A plugin that is shipped with the app.
  - **Third-party plugin.** A plugin that is not shipped with the app and that
    the user adds. It is normally developed outside this repository (see the
    [Plugin guide](plugin-guide/_index.md)).
- **Layout.** What a workspace shows: a tree of nodes, held by the backend (see
  [Workbench](features/workbench/description.md#the-layout)).
  - **Node.** One element of the layout, with a type and an id.
  - **Layout type.** What defines a kind of container node, `tabs` or
    `sections`: what the node holds and its operations.
- **Section type.** A kind of section. It has an id, a label and a default
  width, and creates the content of its sections (see
  [Workbench](features/workbench/description.md#section-types)).
- **Section content.** What one section holds: what it shows and anything behind
  that, such as a terminal's process. It is created when the section is first
  shown and lives until the section is gone or the window is reloaded.
