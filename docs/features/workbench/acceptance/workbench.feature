Feature: Workbench
  As a user with an open workspace
  I want its tabs and sections filling the window
  So that I have a place to work in

  # RWB-1 — an open workspace shows the workbench filling the window; RWB-9 — a section is added;
  # RWB-12 — the shown tab has focus.
  Scenario: The workbench fills an open workspace
    Given an existing workspace named "work"
    And the Stoa application is launched with workspace "work"
    Then the workspace "work" is opened
    And the workbench shows its tabs and a section deck
    And the workbench fills the window
    And the first section has focus
    When the user adds a section
    Then the section deck has one more section
