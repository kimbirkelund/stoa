Feature: Plugin loading
  As a user of Stoa
  I want to add a plugin from a directory of my own
  So that the app does what the built-in plugins do not

  Background:
    Given a plugins directory holding the echo plugin
    And a plugins directory holding a plugin with an invalid manifest
    And an existing workspace named "work"
    And the Stoa application is launched with both plugins directories and workspace "work"
    And the workspace "work" is opened

  # RPL-32, RPL-33, RPL-35 — a built plugin in a directory named by --plugin-dir is loaded.
  Scenario: A plugin from a named directory offers its section type
    Then the user can add an echo section

  # RPL-36, RPL-37, RPL-38 — the plugin's frontend is served its own files and reaches its backend,
  # which answers a request and emits an event.
  Scenario: A plugin's section reaches its backend
    When the user adds an echo section
    Then the echo section has the style of its stylesheet
    When the user sends "stoa-echo" from the echo section
    Then the echo section shows the answer "stoa-echo"
    And the echo section shows the event "stoa-echo"

  # RPL-40 — the plugin with the invalid manifest is skipped, and logged with its directory.
  Scenario: A plugin with an invalid manifest does not stop the others
    Then the user can add an echo section
    And the user can add a terminal section
    And the user cannot add a section of the invalid plugin
    And the application has logged the directory of the invalid plugin
