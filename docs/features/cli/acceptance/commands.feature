Feature: Commands from the command line
  As a script or an agent
  I want to list and run the commands of an open workspace
  So that I can do what its user can do

  # RCL-28
  @wip
  Scenario: Listing the commands for a node
    Given an existing workspace named "work"
    And the Stoa application is launched with workspace "work"
    And the workspace "work" is opened
    When the client is run with "commands list -w work --node tabs-1 --json"
    Then the client exits with code 0
    And the list has the command "tabs.select"
    And the list does not have the command "sections.add"

  # RCL-5, RCL-29, RCL-30 — the endpoint refuses a width that is not sent as a number.
  @wip
  Scenario: Running a command prints its answer
    Given an existing workspace named "work"
    And the Stoa application is launched with workspace "work"
    And the workspace "work" is opened
    When the client is run with "run sections.add -w work --node sections-2 --type terminal --width 600 --json"
    Then the client exits with code 0
    And the command answers that the layout changed, with the id of the added node
    And the layout has the added node as the last section of "sections-2"

  # RCL-5, RCL-7, RCL-8, RCL-10
  @wip
  Scenario: A command that the workspace refuses
    Given an existing workspace named "work"
    And the Stoa application is launched with workspace "work"
    And the workspace "work" is opened
    When the client is run with "run tabs.select -w work --node tabs-1 --child no-such-tab --json"
    Then the client exits with code 1
    And the client prints the error code "refused"
    And the client writes a message to standard error

  # RCL-8, RCL-14
  @wip
  Scenario: Running a command on a workspace that is not open
    Given an existing workspace named "work"
    When the client is run with "run layout.get -w work --json"
    Then the client exits with code 3
    And the client prints the error code "not-open"
