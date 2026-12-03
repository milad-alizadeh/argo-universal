@smoke @electron-only @mac-only
Feature: Desktop pairing
  Scenario Outline: Add a Server pushes Enter code with Back
    When I open "<row>" from the desktop Servers page
    And I go Back from Enter code
    Then I see the desktop Servers page again

    Examples:
      | row          |
      | Add a Server |

  Scenario Outline: Pair with a second Server after retrying a direct connection
    When I open "<row>" from the desktop Servers page
    Then I can pair with a second Server by address after a connection failure

    Examples:
      | row          |
      | Add a Server |
