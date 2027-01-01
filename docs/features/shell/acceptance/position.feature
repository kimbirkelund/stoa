Feature: Shell window position
  As a user or script launching Stoa
  I want to say where its window opens
  So that it does not appear over my work

  # Validates RSH-3 — Place the window.
  Scenario: Application launched with a position opens its window there
    Given the Stoa application is launched with "--position=200,150"
    When the main window opens
    Then the main window is visible
    And the main window's position is 200, 150
