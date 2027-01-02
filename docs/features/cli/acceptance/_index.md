# Command-line client — Acceptance

The grammar, the conversion of flags, the output and the codes are pure logic,
owned by the **unit** tier. The **system** tier proves that the built client,
run as a process of its own, reaches, starts and ends real app processes (see
[testing](../../../testing.md)). The launcher is proven in the packaged app, by
`-Kinds Packaged`, on the platform that runs it. No test installs a deb.

| Requirement            | Owning tier    | Scenario or subject                                                                                     |
| ---------------------- | -------------- | ------------------------------------------------------------------------------------------------------- |
| RCL-1                  | System         | Every scenario runs the client this way                                                                 |
| RCL-2                  | None           | A development script; run by hand                                                                       |
| RCL-3, RCL-4           | Unit           | Parsing each command, and arguments that do not follow the grammar                                      |
| RCL-5, RCL-7           | Unit, System   | Running a command prints its answer; one that the workspace refuses                                     |
| RCL-6                  | Unit           | The text of each result                                                                                 |
| RCL-8, RCL-9           | Unit, System   | The exit code of each error code; the scenarios that end in an error                                    |
| RCL-10                 | System         | A command that the workspace refuses                                                                    |
| RCL-11, RCL-12, RCL-13 | Unit           | Finding a stored name, and names that are not found                                                     |
| RCL-14                 | System         | Running a command on a workspace that is not open                                                       |
| RCL-15, RCL-20, RCL-26 | Unit           | A holder that does not answer; an app that does not become ready or end                                 |
| RCL-16                 | System         | Listing the workspaces with their state; `unresponsive` in the unit tier                                |
| RCL-17                 | System         | Creating a workspace does not open it                                                                   |
| RCL-18                 | Unit           | A name that is taken                                                                                    |
| RCL-19                 | System         | A workspace that was opened is ready for commands                                                       |
| RCL-21                 | System         | Opening a workspace that is open; `--background` and one that is not ready yet in the unit tier         |
| RCL-22, RCL-23, RCL-24 | Unit, System   | The arguments and the environment of the started app                                                    |
| RCL-25                 | System         | Closing a workspace waits until its endpoint is gone                                                    |
| RCL-27                 | Unit           | The entry given after a change                                                                          |
| RCL-28                 | System         | Listing the commands for a node                                                                         |
| RCL-29                 | System         | Running a command prints its answer                                                                     |
| RCL-30, RCL-31         | Unit, System   | Converting flags; a number in the system tier                                                           |
| RCL-33                 | Unit           | A configuration directory that cannot be read; an endpoint that cannot be used                          |
| RCL-34                 | Unit           | An unknown command, an unknown node and a wrong node type, with flags                                   |
| RCL-32                 | Unit           | The limit given to each request                                                                         |
| RCL-35                 | Packaged       | The launcher of the packaged app is run                                                                 |
| RCL-36                 | Unit, Packaged | The words of the grammar and of both launchers; the POSIX launcher, links too; packaged client commands |
| RCL-37                 | Unit           | The POSIX launcher only; starting the app with `stoa.cmd` has no test                                   |
| RCL-38                 | Unit           | The deb install and remove scripts                                                                      |
| RCL-39                 | Unit, System   | The POSIX launcher; `stoa` in a terminal section (`terminal-section.feature`)                           |

## System tier

The scenarios open workspaces with `--background`, so that a run does not take
focus. The one that brings a window to the front is tagged `@foreground`.

| Scenario                                                        | Validates                              | Status        |
| --------------------------------------------------------------- | -------------------------------------- | ------------- |
| Listing the workspaces with their state                         | RCL-16                                 | ✅ Executable |
| Creating a workspace does not open it                           | RCL-17                                 | ✅ Executable |
| A workspace that was opened is ready for commands               | RCL-19, RCL-22, RCL-23, RCL-24, RCE-30 | ✅ Executable |
| Opening a workspace that is open brings its window to the front | RCL-21                                 | ✅ Executable |
| Closing a workspace waits until its endpoint is gone            | RCL-25                                 | ✅ Executable |
| Listing the commands for a node                                 | RCL-28                                 | ✅ Executable |
| Running a command prints its answer                             | RCL-5, RCL-29, RCL-30                  | ✅ Executable |
| A command that the workspace refuses                            | RCL-5, RCL-7, RCL-8, RCL-10            | ✅ Executable |
| Running a command on a workspace that is not open               | RCL-8, RCL-14                          | ✅ Executable |
