Feature: One process per workspace
  As a user with a workspace already open
  I want opening it again to take me to its window
  So that a workspace is never open twice

  # RWS-6, RWS-7 — the second process hands over to the first and exits. Both use the
  # same user-data directory, as in real use.
  @foreground
  Scenario: Starting a second process for a workspace that is already open
    Given an existing workspace named "work"
    And another Stoa process holds the workspace "work"
    And the window of the process that holds "work" is hidden
    When a second Stoa process is started with the same user-data directory and workspace "work"
    Then the second process exits with code 0
    And the window of the process that holds "work" is visible
    And the focus request has reached the process that holds "work"
    And the workspace "work" is still held by the same process
