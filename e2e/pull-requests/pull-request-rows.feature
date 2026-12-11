@github-pulls
Feature: A Session's pull requests from the real GitHub Plugin appear in the Workbench
  The real GitHub Plugin reads a fixture GitHub: four Open pull requests are attached to a Session, and the Workbench
  draws them (ADR-0052). Story tests cover Show more, Show less and opening a row on GitHub.

  Scenario: Four Open pull requests attached to a Session appear as rows
    Given a wide Frame
    And a Session named "Review four pull requests"
    And the Session has the four fixture pull requests attached
    Then the Workbench shows 3 pull request rows

  @web-only
  Scenario Outline: Revisiting a Session shows its pull requests before the Server answers again
    Given a wide Frame with delayable pull request refreshes
    And a Session named "<session>"
    And the Session has the four fixture pull requests attached
    Then the Workbench shows <rows> pull request rows
    When I visit three other Sessions
    And I reopen "<session>" while its pull request refresh is delayed
    Then the revisited Workbench first shows <rows> pull request rows

    Examples:
      | session                   | rows |
      | Review four pull requests | 3    |
