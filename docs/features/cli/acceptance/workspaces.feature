Feature: Workspaces from the command line
  As a script or an agent
  I want to list, create, open and close workspaces
  So that I can prepare a workspace without its user

  # RCL-16
  @wip
  Scenario: Listing the workspaces with their state
    Given an existing workspace named "home"
    And an existing workspace named "work"
    And the Stoa application is launched with workspace "work"
    And the workspace "work" is opened
    When the client is run with "workspaces list --json"
    Then the client exits with code 0
    And the client lists the workspace "home" as "closed", without a process id
    And the client lists the workspace "work" as "open", with the id of the process that holds it

  # RCL-17
  @wip
  Scenario: Creating a workspace does not open it
    When the client is run with "workspaces create work"
    Then the client exits with code 0
    And a workspace file named "work" exists
    When the client is run with "workspaces list --json"
    Then the client lists the workspace "work" as "closed", without a process id

  # RCL-19, RCL-22, RCL-23, RCL-24, RCE-30 — a window-only command sent before the workbench listens
  # would end in "timeout".
  @wip
  Scenario: A workspace that was opened is ready for commands
    Given an existing workspace named "work"
    When the client is run with "workspaces open work --background"
    Then the client exits with code 0
    When the client is run with "run sections.enterContent -w work --node sections-2"
    Then the client exits with code 0

  # RCL-21
  @wip @foreground
  Scenario: Opening a workspace that is open brings its window to the front
    Given an existing workspace named "work"
    And the Stoa application is launched with workspace "work"
    And the workspace "work" is opened
    And the main window is hidden
    When the client is run with "workspaces open work"
    Then the client exits with code 0
    And the main window is visible
    And the focus request has reached the application

  # RCL-25
  @wip
  Scenario: Closing a workspace waits until its endpoint is gone
    Given an existing workspace named "work"
    And the Stoa application is launched with workspace "work"
    And the workspace "work" is opened
    When the client is run with "workspaces close work"
    Then the client exits with code 0
    And the endpoint of the workspace "work" is gone
    And the application exits normally
