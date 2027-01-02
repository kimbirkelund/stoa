@wip
Feature: Commands
  As a script beside a running Stoa
  I want to list and run the commands of an open workspace
  So that I can do what its user can do

  Background:
    Given an existing workspace named "work"
    And the Stoa application is launched with workspace "work"
    And the workspace "work" is opened

  # RCM-1, RCM-6, RCM-14, RCM-16
  Scenario: Listing the commands for a row of tabs
    When the commands for the node "tabs-1" are listed
    Then the list has the command "tabs.select"
    And the list has the command "workspace.close"
    And the list has the command "window.focus"
    And the list has the command "layout.get"
    And the list does not have the command "sections.add"

  # RCM-6, RCM-14, RCM-16, RCM-21
  Scenario: Listing the commands for a deck of sections
    When the commands for the node "sections-2" are listed
    Then the list has the command "sections.add"
    And the list has the command "sections.scroll"
    And the list has the command "sections.enterContent"
    And the list has the command "sections.leaveContent"
    And the list has the command "workspace.close"
    And the list has the command "window.focus"
    And the list has the command "layout.get"
    And the list does not have the command "tabs.select"

  # RCM-7, RCM-17, RCM-18, RWB-25, RWB-28, RWB-33 — "sections-2" is the deck of the first tab, which
  # is no longer selected once a tab was added.
  Scenario: Adding a terminal section to a tab that is not selected
    When the user adds a tab to the second row
    Then the second row has two tabs and the added one is selected
    When the command "sections.add" is run on the node "sections-2" with the arguments '{"type":"terminal"}'
    Then the command answers that the layout changed, with the id of the added node
    And the layout has the added node as the last section of "sections-2"
    When the command "tabs.select" is run on the node "tabs-1" with the arguments '{"child":"sections-2"}'
    Then the command answers that the layout changed, without the id of an added node
    And the section deck shows the added terminal section

  # RCM-19
  Scenario: A refused operation returns its code
    When the command "tabs.select" is run on the node "tabs-1" with the arguments '{"child":"no-such-tab"}'
    Then the endpoint answers with the error code "refused"

  # RCM-9
  Scenario: Running an unknown command returns its code
    When the command "no.such" is run on the node "tabs-1" with the arguments '{}'
    Then the endpoint answers with the error code "unknown-command"

  # RCM-11
  Scenario: A command on a node of the wrong type returns its code
    When the command "tabs.select" is run on the node "sections-2" with the arguments '{"child":"placeholder-3"}'
    Then the endpoint answers with the error code "wrong-node-type"

  # RCM-12
  Scenario: Invalid arguments return their code
    When the command "tabs.select" is run on the node "tabs-1" with the arguments '{"child":7}'
    Then the endpoint answers with the error code "invalid-args"

  # RCM-21, RCM-23
  Scenario: Entering the content of the focused section
    Given the first section has focus
    When the command "sections.enterContent" is run on the node "sections-2" with the arguments '{}'
    Then the endpoint answers that the request succeeded
    And focus is inside the content of the first section
