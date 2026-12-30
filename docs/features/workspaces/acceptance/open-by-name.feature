Feature: Open workspace from the command line
  As a user launching Stoa for a specific workspace
  I want to name it on the command line
  So that it opens directly without the launcher

  # RWS-1 — a workspace named via --workspace=<name> opens directly at startup.
  Scenario: Opening a workspace named on the command line
    Given an existing workspace named "work"
    And the Stoa application is launched with workspace "work"
    Then the workspace "work" is opened

  # RWS-9 — the file exists and is valid, so only the name rule keeps it from opening.
  @wip
  Scenario: A name that breaks the name rule is refused
    Given a valid workspace file named "outside" beside the workspaces directory
    When the Stoa application is launched with workspace "../outside"
    Then the workspace launcher is shown
