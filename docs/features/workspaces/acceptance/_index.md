# Workspaces — Acceptance scenarios

BDD scenarios (Gherkin) for application-level workspace lifecycle. These
`.feature` files **are** the executable acceptance tests:
[playwright-bdd](https://github.com/vitalets/playwright-bdd) generates
Playwright specs from them using the step definitions in
`tests/acceptance/steps/`.

| Scenario                                                       | Validates    | Status        |
| -------------------------------------------------------------- | ------------ | ------------- |
| Opening a workspace named on the CLI                           | RWS-1        | ✅ Executable |
| A name that breaks the name rule is refused                    | RWS-9        | `@wip`        |
| Starting a second process for a workspace that is already open | RWS-6, RWS-7 | `@wip`        |

RWS-8 (close) is proven through the endpoint, by the
[Control endpoint](../../control-endpoint/acceptance/_index.md) scenarios.
RWS-10 (casing), RWS-12 (a holder that cannot be switched to), RWS-13 (release
after a failed open) and RWS-14 (names that differ only in casing share one
endpoint) are owned by the **unit** tier. RWS-5 and RWS-11 have no test of their
own.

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
