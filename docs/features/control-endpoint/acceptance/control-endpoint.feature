Feature: Control endpoint
  As a process beside a running Stoa
  I want to reach the process that holds a workspace by the workspace's name
  So that I can tell that the workspace is open and send it requests

  Background:
    Given an existing workspace named "work"
    And the Stoa application is launched with workspace "work"
    And the workspace "work" is opened

  # RCE-1, RCE-3, RCE-10, RCE-11, RCE-15, RCE-30
  Scenario: The endpoint tells which workspace the process holds
    When "ping" is sent to the endpoint of the workspace "work"
    Then the endpoint answers with the workspace "work", the id of the process, protocol 1 and whether the window is ready
    And the endpoint of the workspace "work" comes to answer that the window is ready

  # RCE-30
  Scenario: The window is no longer ready once its page is gone
    Given the endpoint of the workspace "work" comes to answer that the window is ready
    When the window leaves its page
    Then the endpoint of the workspace "work" comes to answer that the window is not ready

  # RCE-12, RCE-14
  Scenario: An unknown command is refused
    When "no.such" is sent to the endpoint of the workspace "work"
    Then the endpoint answers with the error code "unknown-command"

  # RCE-16
  @foreground
  Scenario: Bringing the window to the front
    Given the main window is hidden
    When "window.focus" is sent to the endpoint of the workspace "work"
    Then the endpoint answers that the request succeeded
    And the main window is visible
    And the focus request has reached the application

  # RCE-9, RCE-17, RWS-8
  Scenario: Closing the workspace ends the process and its endpoint
    When "workspace.close" is sent to the endpoint of the workspace "work"
    Then the endpoint answers that the request succeeded
    And the application exits normally
    And the endpoint of the workspace "work" is gone
