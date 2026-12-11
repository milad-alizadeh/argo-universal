Feature: App in the background
  Scenario: Returning from the background keeps the open Session
    Given a wide Frame
    And Sessions named "Plan the release" and "Fix the login test"
    When I open the Session "Plan the release"
    And I open the Session "Fix the login test"
    And the App goes to the background and comes back
    Then the Feed shows "Fix the login test" instead of "Plan the release"
