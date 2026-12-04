Feature: Agent sign-in
  The Engine's auth integration tests (packages/engine/src/agents/auth) cover the failed, cancelled, terminal and
  launch-failure paths; this keeps the one path a person takes through the App.

  Scenario: Configuration asks for sign-in before Send
    Given a wide Frame
    And Agent 1 needs sign-in
    When I open a New Session
    And I open the configuration picker
    Then the App asks to authenticate to Agent 1 with "Sign in"
    When I choose the sign-in method "Sign in"
    Then the sign-in callout is gone
    And the Composer shows Agent options
    And configuration discovery has not sent a prompt
    When I send the prompt "Only Send creates my Session"
    Then the Agent replies "The shared fixture completed this Turn."

  Scenario Outline: Terminal output streams while the sign-in waits for input @web-only
    Given a <frame> Frame
    And Agent 1 signs in through a terminal
    And sign-in terminal requests are observed
    When I open a New Session
    And I open the configuration picker
    Then the App asks to authenticate to Agent 1 with "Terminal sign-in"
    When I choose the sign-in method "Terminal sign-in"
    Then the sign-in terminal shows "Continue in your browser"
    And the sign-in terminal uses one subscription and no polling requests
    When I press Enter in the sign-in terminal
    Then the sign-in callout is gone
    And the Composer shows Agent options
    And no sign-in terminal subscription remains open
    And the configuration shows model "Large" and effort "High"

    Examples:
      | frame |
      | wide  |
      | phone |
