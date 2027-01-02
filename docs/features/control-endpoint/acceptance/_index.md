# Control endpoint — Acceptance

The address rule and the protocol are pure logic, owned by the **unit** tier.
The **system** tier proves that a real process binds the endpoint, answers on it
and lets it go (see [testing](../../../testing.md)).

| Requirement    | Owning tier  | Scenario or subject                                                                                                       |
| -------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------- |
| RCE-1          | System       | The endpoint tells which workspace the process holds                                                                      |
| RCE-2          | System       | [One process per workspace](../../workspaces/acceptance/_index.md)                                                        |
| RCE-3, RCE-4   | Unit         | The address for each platform, and its length check                                                                       |
| RCE-5, RCE-6   | Unit         | The directory of the socket                                                                                               |
| RCE-7          | System       | [One process per workspace](../../workspaces/acceptance/_index.md)                                                        |
| RCE-8          | Unit, System | Opening a workspace whose process was killed                                                                              |
| RCE-9          | System       | Closing the workspace ends the process and its endpoint                                                                   |
| RCE-10, RCE-13 | Unit         | Encoding, and decoding of partial and joined lines                                                                        |
| RCE-11, RCE-12 | Unit, System | The scenarios of `control-endpoint.feature`                                                                               |
| RCE-14         | System       | An unknown command is refused                                                                                             |
| RCE-15         | System       | The endpoint tells which workspace the process holds                                                                      |
| RCE-16         | System       | Bringing the window to the front                                                                                          |
| RCE-17         | System       | Closing the workspace ends the process and its endpoint                                                                   |
| RCE-18         | Unit         | An endpoint that accepts the connection but does not answer                                                               |
| RCE-19         | Unit         | A line that is not a valid request                                                                                        |
| RCE-24         | Unit         | A command that throws                                                                                                     |
| RCE-21         | Unit         | `window.focus` and `ping` while quitting                                                                                  |
| RCE-22         | Unit         | Several claims of one stale address at once                                                                               |
| RCE-25         | Unit         | A process that hangs with a full queue; a socket file that is deleted                                                     |
| RCE-23         | Unit         | A symbolic link, and a directory that does not exist yet                                                                  |
| RCE-20         | Unit         | `window.focus` before the window can be opened                                                                            |
| RCE-26, RCE-27 | Unit         | Looking up a name; the codes of the protocol                                                                              |
| RCE-30         | Unit, System | `ready` in each answer; the window is no longer ready once its page is gone; [on opening](../../cli/acceptance/_index.md) |
| RCE-30         | Component    | The workbench tells that it listens only once it has its layout                                                           |
| RCE-28, RCE-29 | System       | The scenarios of [Commands](../../commands/acceptance/_index.md)                                                          |

## System tier

CI runs the app without a window manager, where a window cannot be minimized and
focus cannot be observed. The focus scenarios therefore hide the window first,
and check that it is visible again and that the focus request reached the
process.

| Scenario                                                | Validates                                    | Status        |
| ------------------------------------------------------- | -------------------------------------------- | ------------- |
| The endpoint tells which workspace the process holds    | RCE-1, RCE-3, RCE-10, RCE-11, RCE-15, RCE-30 | ✅ Executable |
| The window is no longer ready once its page is gone     | RCE-30                                       | ✅ Executable |
| An unknown command is refused                           | RCE-12, RCE-14                               | ✅ Executable |
| Bringing the window to the front                        | RCE-16                                       | ✅ Executable |
| Closing the workspace ends the process and its endpoint | RCE-9, RCE-17, RWS-8                         | ✅ Executable |
| Opening a workspace whose process was killed            | RCE-8                                        | ✅ Executable |
