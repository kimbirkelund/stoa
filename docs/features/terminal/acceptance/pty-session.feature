Feature: Terminal sessions
  As the application's window
  I want to run processes on real pseudo-terminals
  So that the user can work with any shell or program

  # RTM-1 — a process is started; RTM-5 — input reaches it; RTM-6 — its output comes back.
  Scenario: A command typed into a shell yields output
    Given the Stoa application is launched without a workspace
    When a terminal session is started with PowerShell
    And a command that puts together "stoa-ok" is typed into the session
    Then the session's output contains "stoa-ok"

  # RTM-5 — input reaches the process; RTM-11 — its exit code is reported.
  Scenario: Leaving a shell reports its exit code
    Given the Stoa application is launched without a workspace
    When a terminal session is started with PowerShell
    And "exit 7" is typed into the session
    Then the session is reported to have exited with code 7

  # RTM-3 — a command that cannot be started is rejected.
  Scenario: A command that does not exist is rejected
    Given the Stoa application is launched without a workspace
    When a terminal session is requested with the command "stoa-no-such-command"
    Then the request is rejected with "Command not found: stoa-no-such-command"

  # RTM-12 — closing a window ends its sessions; RTM-14 — by force when needed.
  Scenario: Closing a window ends a process that ignores the hang-up
    Given the Stoa application is launched without a workspace
    And another window is open
    When a terminal session is started with a process that ignores the hang-up
    And the window of the session is closed
    Then the session's process is gone
    And the application is still running

  # RTM-13 — quitting ends all sessions; RTM-14 — by force when needed.
  Scenario: Quitting ends a process that ignores the hang-up
    Given the Stoa application is launched without a workspace
    When a terminal session is started with a process that ignores the hang-up
    And the application is told to quit
    Then the application exits normally
    And the session's process is gone
