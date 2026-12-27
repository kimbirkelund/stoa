# Features

Per-feature requirements and descriptions. Each feature lives in its own
directory with an `_index.md` entry point.

Each feature has a unique **2-character code** used to form its requirement IDs
(`RF-N`); see [conventions](../conventions.md).

| Feature                                            | Code | Status      | Description                                                                                                                                          |
| -------------------------------------------------- | ---- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Shell](shell/_index.md)                           | `SH` | In progress | The application platform that hosts all features: window and lifecycle, reaching a ready state.                                                      |
| [Workspaces](workspaces/_index.md)                 | `WS` | In progress | Application-level workspace lifecycle: startup resolution (command-line name / launcher), name-based storage in the config dir, unopenable handling. |
| [Workspace launcher](workspace-launcher/_index.md) | `WL` | In progress | Selecting an existing workspace by name or creating a new one — the launcher RWS-2 presents.                                                         |
| [Tab control](tab-control/_index.md)               | `TC` | In progress | Reusable two-level tab control: select, close, add, configurable keymap, CSS-driven layout and theme.                                                |
| [Section deck](section-deck/_index.md)             | `SD` | In progress | Reusable horizontally scrolling deck of sections that overlap like paper: spines, pinning, resizing.                                                 |
| [Projects](projects/_index.md)                     | `PJ` | In progress | Presenting the open workspace's active projects as navigable tabs.                                                                                   |
| [Workbench](workbench/_index.md)                   | `WB` | In progress | What an open workspace shows: the tab control with a section deck in its panel, with placeholder content.                                            |
| [Terminal](terminal/_index.md)                     | `TM` | In progress | Interactive processes on real pseudo-terminals: start, input, output, resize, kill, exit code. No user interface yet.                                |

See the [foundations](../_index.md#foundations) for global constraints,
cross-cutting requirements, and definitions that all features must honor.
