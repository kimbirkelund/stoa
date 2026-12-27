# Terminal — Acceptance

The session rules are owned by the **unit** tier, tested against a fake pseudo-terminal. The round
trip through a real pseudo-terminal is owned by the **system** tier (see
[testing](../../../testing.md)). There is no user interface, so nothing is owned by the component
tier.

The unit tests exist, in `src/main/terminals.test.ts`; for finding the command
(RTM-3), in `src/main/command-lookup.test.ts`; and for requests before the first output on Windows, in
`src/main/held-pty.test.ts`. The system tier is `pty-session.feature`.

| Requirement | Owning tier | What is proven there                                                     |
| ----------- | ----------- | ------------------------------------------------------------------------ |
| RTM-1       | Unit        | Everything given is passed on; a real process starting in system         |
| RTM-2       | Unit        | The defaults for working directory and environment                       |
| RTM-3       | Unit        | Command lookup, rejection, no session left; a missing command in system  |
| RTM-4       | Unit        | Rejection, and the running session unaffected                            |
| RTM-5       | Unit        | Input reaches the right session; a real process receiving it in system   |
| RTM-6       | Unit        | Output is reported with the session id; delivery to the window in system |
| RTM-7       | Unit        | The size reaches the right session                                       |
| RTM-8       | Unit        | Columns and rows below 1                                                 |
| RTM-9       | Unit        | Input, resize and kill for an unknown id                                 |
| RTM-10      | Unit        | The right session is killed                                              |
| RTM-11      | Unit        | Report and freed id; a real exit code in system                          |
| RTM-12      | Unit        | Only the sessions of that creator are ended; a real window in system     |
| RTM-13      | Unit        | All sessions are ended, and waited for; a real quit in system            |
| RTM-14      | Unit        | Force after the grace period, called off by an exit; real in system      |
| RTM-15      | Unit        | Pseudo-terminal closed, then given up on, in bounded time                |

## Scenarios

The `.feature` files are the executable acceptance tests (see
[testing](../../../testing.md)); their steps are in `tests/acceptance/steps/`.

| Scenario                                                 | Validates           | Status        |
| -------------------------------------------------------- | ------------------- | ------------- |
| A command typed into a shell yields output               | RTM-1, RTM-5, RTM-6 | ✅ Executable |
| Leaving a shell reports its exit code                    | RTM-5, RTM-11       | ✅ Executable |
| A command that does not exist is rejected                | RTM-3               | ✅ Executable |
| Closing a window ends a process that ignores the hang-up | RTM-12, RTM-14      | ✅ Executable |
| Quitting ends a process that ignores the hang-up         | RTM-13, RTM-14      | ✅ Executable |
