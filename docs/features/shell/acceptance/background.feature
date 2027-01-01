Feature: Shell launch in the background
  As a user or script launching Stoa
  I want the application to start without taking focus
  So that I can go on with what I am doing

  # Validates RSH-2 — Launch in the background.
  Scenario: Application launched in the background does not ask for focus
    Given the Stoa application is launched with "--background"
    When the main window opens
    Then the main window is visible
    And the application has not asked for focus
