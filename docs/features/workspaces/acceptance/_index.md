# Workspaces — Acceptance scenarios

BDD scenarios (Gherkin) for application-level workspace lifecycle. These
`.feature` files **are** the executable acceptance tests:
[playwright-bdd](https://github.com/vitalets/playwright-bdd) generates
Playwright specs from them using the step definitions in
`tests/acceptance/steps/`.

| Scenario                                                       | Validates     | Status        |
| -------------------------------------------------------------- | ------------- | ------------- |
| Opening a workspace named on the CLI                           | RWS-1         | ✅ Executable |
| A name that breaks the name rule is refused                    | RWS-9         | ✅ Executable |
| Starting a second process for a workspace that is already open | RWS-6, RWS-7  | ✅ Executable |
| Closing the window ends the process and frees the endpoint     | RWS-16, RCE-9 | ✅ Executable |
| Closing the window of the launcher ends the process            | RWS-16        | ✅ Executable |
| The page cannot open a second window                           | RWS-15        | ✅ Executable |

RWS-8 (close) is proven through the endpoint, by the
[Control endpoint](../../control-endpoint/acceptance/_index.md) scenarios.
RWS-10 (casing), RWS-12 (a holder that cannot be switched to), RWS-13 (release
after a failed open) and RWS-14 (names that differ only in casing share one
endpoint) are owned by the **unit** tier, and so are RWS-5 (one workspace per
process) and RWS-11 (the window gets the workspace held), in
`src/backend/workspaceHolder.test.ts`. Of RWS-15 (one window), the system tier
shows that the page cannot open a second one.

## Notes

- The startup workspace is named via a `--workspace=<name>` command-line
  argument. A name that cannot be opened falls back to the launcher; surfacing
  that to the user is RWS-4 (not yet specified as a scenario).
- Scenarios run against a throwaway config dir (`STOA_CONFIG_DIR` → the
  scenario's `--user-data-dir`), so they never touch the real `~/.config/stoa`.
- In the scenario with a second process, both processes use **one shared
  user-data directory**, as they do in real use (see
  [Architecture](../../../architecture.md#processes)).
- The holder's window is hidden first, so that the scenario cannot pass without
  the switch.
