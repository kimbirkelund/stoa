Feature: Client command given to the app
  As a user or script that wants the command-line client
  I want the app to refuse a command that is meant for the client
  So that I learn the right way in instead of getting a window

  # Validates RSH-4 — Refuse a client command.
  @wip
  Scenario: The app started with a client command exits without a window
    When the Stoa application is started with the client command "workspaces list"
    Then the application exits with code 2 without having opened a window
    And the application has written that the "stoa" launcher is the way in
