Feature: Control endpoint
  As a process beside a running Stoa
  I want to reach the process that holds a workspace by the workspace's name
  So that I can tell that the workspace is open and send it requests

  Background:
    Given an existing workspace named "work"
    And the Stoa application is launched with workspace "work"
    And the workspace "work" is opened

  # RCE-1, RCE-3, RCE-10, RCE-11, RCE-15
  @wip
  Scenario: The endpoint tells which workspace the process holds
    When "ping" is sent to the endpoint of the workspace "work"
    Then the endpoint answers with the workspace "work", the id of the process and protocol 1

  # RCE-12, RCE-14
  @wip
  Scenario: An unknown command is refused
    When "no.such" is sent to the endpoint of the workspace "work"
    Then the endpoint answers with the error code "unknown-command"

  # RCE-16
  @wip
  Scenario: Bringing the window to the front
    Given the main window is hidden
    When "window.focus" is sent to the endpoint of the workspace "work"
    Then the endpoint answers that the request succeeded
    And the main window is visible
    And the focus request has reached the application

  # RCE-9, RCE-17, RWS-8
  @wip
  Scenario: Closing the workspace ends the process and its endpoint
    When "workspace.close" is sent to the endpoint of the workspace "work"
    Then the endpoint answers that the request succeeded
    And the application exits normally
    And the endpoint of the workspace "work" is gone
