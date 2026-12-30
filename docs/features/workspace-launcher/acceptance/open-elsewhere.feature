Feature: Workspaces open in another process
  As a user with several Stoa windows
  I want the launcher to show which workspaces are already open
  So that I know that choosing one takes me to its window

  # RWL-5 — only the held workspace is marked.
  @wip
  Scenario: The launcher marks a workspace that is open in another window
    Given an existing workspace named "work"
    And an existing workspace named "personal"
    And another Stoa process holds the workspace "work"
    When the Stoa application is launched without a workspace
    Then the launcher marks the workspace "work" as open in another window
    And the launcher does not mark the workspace "personal"

  # RWL-6, RWS-7
  @wip
  Scenario: Choosing a marked workspace switches to its window and closes the launcher
    Given an existing workspace named "work"
    And another Stoa process holds the workspace "work"
    And the window of the process that holds "work" is hidden
    And the Stoa application is launched without a workspace
    When the user selects the workspace "work" from the launcher
    Then the application exits normally
    And the window of the process that holds "work" is visible
    And the focus request has reached the process that holds "work"

  # RWL-7 — the workspace is opened elsewhere only after the launcher made its list. The
  # step triggers the focus event in the app: CI has no window manager to move focus.
  @wip
  Scenario: The launcher updates the marks when its window gains focus
    Given an existing workspace named "work"
    And the Stoa application is launched without a workspace
    And the launcher does not mark the workspace "work"
    And another Stoa process holds the workspace "work"
    When the launcher window receives a focus event
    Then the launcher marks the workspace "work" as open in another window
