Feature: Process environment
  As a user of Stoa
  I want a Stoa started from another one to forget its workspace and node
  So that no process is told of a node that is not its own

  # RPL-61 — the values that the application inherits are not kept.
  Scenario: Values of an outer Stoa are not kept
    Given the Stoa application is launched from a terminal of another Stoa
    Then the application's environment has neither STOA_WORKSPACE nor STOA_NODE
