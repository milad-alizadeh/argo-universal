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
    When I pair again with the shown Server after it unpairs this App
    Then the pairing page is gone when I reopen Settings
    When I show both Servers in turn and unpair the shown Server
    Then the App has handled each navigation action

    Examples:
      | row          |
      | Add a Server |

  Scenario: Switching Servers keeps New Session open
    When I open "Add a Server" from the desktop Servers page
    And I can pair with a second Server by address after a connection failure
    Then I can choose each Server's Project after switching Servers in New Session
