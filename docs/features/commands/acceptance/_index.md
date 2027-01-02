# Commands — Acceptance

The registry, the layout's commands and the map of key commands are pure logic,
owned by the **unit** tier. What the deck does for a window-only command is
owned by the **component** tier. The **system** tier proves that a request to
the endpoint of a real process reaches the layout and the window (see
[testing](../../../testing.md)).

| Requirement            | Owning tier       | Scenario or subject                                                                                     |
| ---------------------- | ----------------- | ------------------------------------------------------------------------------------------------------- |
| RCM-1                  | Unit              | The definitions of the layout's commands                                                                |
| RCM-2, RCM-3, RCM-4    | Unit              | The registry                                                                                            |
| RCM-5                  | Unit              | Listing without a node                                                                                  |
| RCM-6                  | Unit, System      | Listing the commands for a row of tabs, and for a deck of sections                                      |
| RCM-7                  | Unit, System      | The scenarios of `commands.feature`                                                                     |
| RCM-8                  | Unit, System      | The scenarios of the [control endpoint](../../control-endpoint/acceptance/_index.md)                    |
| RCM-9, RCM-11, RCM-12  | Unit, System      | The scenarios that return an error code                                                                 |
| RCM-10, RCM-13         | Unit              | The registry's checks and their order                                                                   |
| RCM-14                 | System            | Listing the commands for a row of tabs                                                                  |
| RCM-15                 | Unit              | The answer of `layout.get`                                                                              |
| RCM-16                 | Unit              | One command per operation of each layout type                                                           |
| RCM-17, RCM-18         | Unit, System      | Adding a terminal section to a tab that is not selected                                                 |
| RCM-19                 | Unit, System      | A refused operation returns its code                                                                    |
| RCM-20                 | Unit              | `sections.add` with an unknown section type                                                             |
| RCM-21                 | System            | Listing the commands for a deck of sections                                                             |
| RCM-22, RCM-24, RCM-25 | Component         | Stories of the section deck; another `direction` in the unit tier                                       |
| RCM-23                 | Component, System | Entering the content of the focused section                                                             |
| RCM-26, RCM-28         | Unit              | Sending a command to the window                                                                         |
| RCM-29                 | Unit              | A command run while quitting; one still waiting for the window, or for its answer, when the quit starts |
| RCM-27                 | Unit              | A `sections` node that is not the shown one                                                             |
| RCM-30                 | Unit              | Every key command has an entry that names a registered command                                          |

## System tier

The feature is tagged `@wip` until its steps are implemented.

| Scenario                                                | Validates                                     | Status |
| ------------------------------------------------------- | --------------------------------------------- | ------ |
| Listing the commands for a row of tabs                  | RCM-1, RCM-6, RCM-14, RCM-16                  | `@wip` |
| Listing the commands for a deck of sections             | RCM-6, RCM-14, RCM-16, RCM-21                 | `@wip` |
| Adding a terminal section to a tab that is not selected | RCM-7, RCM-17, RCM-18, RWB-25, RWB-28, RWB-33 | `@wip` |
| A refused operation returns its code                    | RCM-19                                        | `@wip` |
| Running an unknown command returns its code             | RCM-9                                         | `@wip` |
| A command on a node of the wrong type returns its code  | RCM-11                                        | `@wip` |
| Invalid arguments return their code                     | RCM-12                                        | `@wip` |
| Entering the content of the focused section             | RCM-21, RCM-23                                | `@wip` |
