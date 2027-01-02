# Each scenario starts a shell and waits for it several times.
@timeout:120000
Feature: Terminal section
  As a user with an open workspace
  I want a shell in a section of the workbench
  So that I can work in it as in any terminal

  Background:
    Given an existing workspace named "work"
    And the Stoa application is launched with workspace "work"
    And the workspace "work" is opened
    When the user adds a terminal section
    Then the terminal shows a prompt
    When the user goes to the terminal and turns off its command history

  # RTM-16 — the section runs a shell; RTM-17 — typing reaches it, also a chord that the tab control
  # uses elsewhere; RTM-18 — its output is shown.
  Scenario: A command typed into a terminal section shows its output
    When the user types a command that puts together "stoa-ok"
    Then the terminal shows the line "stoa-ok"
    When the user presses "Control+l" in the terminal
    Then the terminal no longer shows the line "stoa-ok"

  # RTM-18 — a full-screen program has the screen to itself, and the earlier screen comes back.
  Scenario: A full-screen program draws and restores the screen
    When the user types a command that puts together "stoa-ok"
    Then the terminal shows the line "stoa-ok"
    When the user runs a full-screen program that puts together "stoa-full" at row 5, column 10
    Then the terminal shows only "stoa-full", at row 5, column 10
    When the user presses "q" in the terminal
    Then the terminal shows the line "stoa-ok"
    And the terminal no longer shows the line "stoa-full"

  # RTM-24 — the exit code is shown when the shell ends.
  Scenario: Leaving the shell shows its exit code
    When the user types "exit 3" into the terminal
    Then the terminal section shows "Exited (code 3)"

  # RTM-27 — the shell learns its workspace and its own section.
  Scenario: A terminal section's shell knows its workspace and node
    When the user types a command that prints STOA_WORKSPACE and STOA_NODE
    Then the terminal shows the workspace "work" and the id of its section

  # RPL-60, RCL-39 — the stoa command of a checkout is on PATH.
  Scenario: A terminal section's shell can run stoa
    When the user types a command that looks for "work" in the output of stoa
    Then the terminal shows the line "listed=True"
