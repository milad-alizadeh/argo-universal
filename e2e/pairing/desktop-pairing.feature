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

  Scenario: A Schedule uses the Session on the Server now shown
    Given a wide Frame
    And another Project has a Session
    When I open the Session "Support work"
    And I open "Add a Server" from the desktop Servers page
    Then I can pair with a second Server by address after a connection failure
    When I open a Session named "Remote work" on the second Server
    And I open Scheduled
    And I open the New Schedule form
    Then the form uses "project" and Agent 1 from the second Server

  Scenario: Switching Servers keeps New Session open
    When I open "Add a Server" from the desktop Servers page
    And I can pair with a second Server by address after a connection failure
    Then I can choose each Server's Project after switching Servers in New Session

  Scenario Outline: Opening Sessions on two Servers preserves the Feed across <action>
    Given a Session named "Plan the release"
    And a second Server with a Session named "Check the Mac mini"
    When I pair with the second Server from the desktop Servers page
    And I show This computer's Sessions from its Server page
    And I open the Session "Plan the release"
    And the Session URL names This computer
    And I watch for errors while I switch Servers
    And I open the Session "Check the Mac mini" in the second Server's tab
    Then the Feed shows "Check the Mac mini" instead of "Plan the release"
    And no Session failed to open and nothing was thrown
    And the Session URL names the second Server
    When I <action> in the desktop window
    Then the Feed shows "<shown>" instead of "<hidden>"
    And the Session URL names <server>
    And no Session failed to open and nothing was thrown
    When I open the Session "Plan the release" in This computer's tab
    Then the Feed shows "Plan the release" instead of "Check the Mac mini"
    And no Session failed to open and nothing was thrown
    When I open the Session "Check the Mac mini" in the second Server's tab
    Then the Feed shows "Check the Mac mini" instead of "Plan the release"
    And no Session failed to open and nothing was thrown
    And the App has handled each navigation action

    Examples:
      | action | shown              | hidden             | server            |
      | go Back | Plan the release   | Check the Mac mini | This computer     |
      | reload  | Check the Mac mini | Plan the release   | the second Server |

  Scenario: Switching Servers again and again keeps only the shown and the previous Feed mounted
    Given a Session named "Plan the release"
    And a second Server with a Session named "Check the Mac mini"
    When I pair with the second Server from the desktop Servers page
    And I show This computer's Sessions from its Server page
    And I switch Servers 8 times between "Plan the release" and "Check the Mac mini"
    Then at most 2 Feeds are mounted

  Scenario: Back reaches each Session after its page was let go
    Given a Session named "Plan the release"
    And a second Server with a Session named "Check the Mac mini"
    When I pair with the second Server from the desktop Servers page
    And I show This computer's Sessions from its Server page
    And I switch Servers 8 times between "Plan the release" and "Check the Mac mini"
    And I go Back in the desktop window
    Then the Feed shows "Plan the release" instead of "Check the Mac mini"
    When I go Back in the desktop window
    Then the Feed shows "Check the Mac mini" instead of "Plan the release"
    When I go Back in the desktop window
    Then the Feed shows "Plan the release" instead of "Check the Mac mini"

  Scenario: Opening a Started Session from the Feed reaches its paired Server
    Given Agent 1 delegates to a paired Server
    When I pair with the second Server from the desktop Servers page
    And I show This computer's Sessions from its Server page
    And I watch for errors while I switch Servers
    And a Session named "Delegate to the paired Server"
    And I open the started Session "Review delegated work" from the Feed
    Then the Session URL names the second Server
    And no Session failed to open and nothing was thrown
