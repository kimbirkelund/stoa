Feature: The layout survives a reload
  As a user with an open workspace
  I want my tabs and sections to still be there after the window reloads
  So that a reload does not cost me my layout

  Background:
    Given an existing workspace named "work"
    And the Stoa application is launched with workspace "work"
    Then the workspace "work" is opened

  # RWB-22 — the main process holds the layout; RWB-29 — it survives a reload, with its focused section;
  # RWB-12 — the shown tab has focus. An operation of the new page takes effect too.
  Scenario: The layout survives a reload of the window
    When the user adds a section
    Then the section deck has one more section
    When the window is reloaded
    Then the workspace "work" is opened
    And the section deck has one more section
    And the added section has focus
    When the user adds a section
    Then the section deck has two more sections

  # RWB-29 — the tabs and the selection survive a reload.
  Scenario: The selected tab survives a reload of the window
    When the user adds a tab to the second row
    Then the second row has two tabs and the added one is selected
    When the window is reloaded
    Then the workspace "work" is opened
    And the second row has two tabs and the added one is selected

  # RWB-27 — the main process counts the operations of the new page from the start. If it did not, its
  # report of the change from elsewhere would acknowledge the pinning before that was sent, and the
  # window would show it only after an answer.
  Scenario: Operations after a reload show at once
    When the user adds a section
    Then the section deck has one more section
    When the window is reloaded
    Then the workspace "work" is opened
    When the layout is changed from outside the window
    Then the window shows the change
    When the user pins the first section
    Then it shows as pinned before the main process has answered
    And it is still pinned once the main process has answered
