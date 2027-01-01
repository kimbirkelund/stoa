Feature: Closing the window quits the process
  As a user who closes the window of a workspace
  I want its process to end
  So that no process holds a workspace unseen

  # RWS-16, RCE-9 — on every platform, macOS included.
  Scenario: Closing the window ends the process and frees the endpoint
    Given an existing workspace named "work"
    And the Stoa application is launched with workspace "work"
    And the workspace "work" is opened
    When the main window is closed
    Then the application exits normally
    And the endpoint of the workspace "work" is gone

  # RWS-16 — a process that shows the launcher holds no workspace, and quits all the same.
  Scenario: Closing the window of the launcher ends the process
    Given the Stoa application is launched without a workspace
    And the workspace launcher is shown
    When the main window is closed
    Then the application exits normally

  # RWS-15 — neither a page nor a plugin in it can open a second window.
  Scenario: The page cannot open a second window
    Given the Stoa application is launched without a workspace
    And the workspace launcher is shown
    When the page asks to open another window
    Then the application has one window
