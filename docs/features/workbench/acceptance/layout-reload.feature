Feature: The layout survives a reload
  As a user with an open workspace
  I want my tabs and sections to still be there after the window reloads
  So that a reload does not cost me my layout

  Background:
    Given an existing workspace named "work"
    And the Stoa application is launched with workspace "work"
    Then the workspace "work" is opened

  # RWB-22 — the main process holds the layout; RWB-29 — it survives a reload, with its focused section;
  # RWB-12 — the shown tab has focus.
  @wip
  Scenario: The layout survives a reload of the window
    When the user adds a section
    Then the section deck has one more section
    When the window is reloaded
    Then the workspace "work" is opened
    And the section deck has one more section
    And the added section has focus

  # RWB-29 — the tabs and the selection survive a reload.
  @wip
  Scenario: The selected tab survives a reload of the window
    When the user adds a tab to the second row
    Then the second row has two tabs and the added one is selected
    When the window is reloaded
    Then the workspace "work" is opened
    And the second row has two tabs and the added one is selected
