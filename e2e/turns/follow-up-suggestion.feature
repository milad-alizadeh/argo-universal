Feature: Follow-up suggestions
  Scenario: A finished Turn offers the next Prompt in the Composer
    Given a wide Frame
    And Agent 1 predicts the next Prompt
    And a New Session with Agent 1
    When I send the prompt "Fix the failing test"
    Then the Composer offers the suggestion "Run the smoke suite"

  Scenario: A retained Session remembers its current dismissal
    Given a wide Frame
    And Agent 1 predicts the next Prompt
    And a Session named "Other Session"
    And a New Session with Agent 1
    When I send the prompt "Fix the failing test"
    Then the Composer offers the suggestion "Run the smoke suite"
    When I dismiss the follow-up suggestion
    And I open the Session "Other Session"
    And I open the Session "Fix the failing test"
    Then the Composer hides the suggestion "Run the smoke suite"
    When I send a follow-up prompt "Check the corrected test"
    Then the Composer offers the suggestion "Run the smoke suite"

  Scenario: Returning to a Session on a phone keeps the dismissal
    Given a phone Frame
    And Agent 1 predicts the next Prompt
    And a New Session with Agent 1
    When I send the prompt "Fix the failing test"
    Then the Composer offers the suggestion "Run the smoke suite"
    When I dismiss the follow-up suggestion
    And I press Back in the page header
    And I open the Session "Fix the failing test"
    Then the Composer hides the suggestion "Run the smoke suite"
