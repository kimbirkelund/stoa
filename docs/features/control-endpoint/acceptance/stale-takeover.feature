Feature: Taking over a stale endpoint
  As a user whose Stoa process crashed
  I want to open the same workspace again
  So that a crash does not lock me out of the workspace

  # RCE-8 — on macOS and Linux the killed process leaves its socket file behind; on
  # Windows its pipe is gone, and opening the workspace must work just the same.
  @wip
  Scenario: Opening a workspace whose process was killed
    Given an existing workspace named "work"
    And another Stoa process that held the workspace "work" was killed
    When the Stoa application is launched with workspace "work"
    Then the workspace "work" is opened
    And the endpoint of the workspace "work" answers for the launched application
