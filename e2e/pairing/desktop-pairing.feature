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
    And only the shown Session draws its Feed
    And no Session failed to open and nothing was thrown
    When I open the Session "Check the Mac mini" in the second Server's tab
    Then the Feed shows "Check the Mac mini" instead of "Plan the release"
    And only the shown Session draws its Feed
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
    And I switch Servers 8 times between "Plan the release and Check the Mac mini"
    Then at most 2 Feeds are mounted

  Scenario: Back reaches each Session after its page was let go
    Given a Session named "Plan the release"
    And a second Server with a Session named "Check the Mac mini"
    When I pair with the second Server from the desktop Servers page
    And I show This computer's Sessions from its Server page
    And I switch Servers 8 times between "Plan the release and Check the Mac mini"
    And I go Back in the desktop window
    Then the Feed shows "Plan the release" instead of "Check the Mac mini"
    When I go Back in the desktop window
    Then the Feed shows "Check the Mac mini" instead of "Plan the release"
    When I go Back in the desktop window
    Then the Feed shows "Plan the release" instead of "Check the Mac mini"

  Scenario: Back still reaches the other Server's Session after the App returns from the background
    Given a Session named "Plan the release"
    And a second Server with a Session named "Check the Mac mini"
    When I pair with the second Server from the desktop Servers page
    And I show This computer's Sessions from its Server page
    And I open the Session "Plan the release"
    And I open the Session "Check the Mac mini" in the second Server's tab
    And the App goes to the background and comes back
    Then the Feed shows "Check the Mac mini" instead of "Plan the release"
    When I go Back in the desktop window
    Then the Feed shows "Plan the release" instead of "Check the Mac mini"

  Scenario: A connected Server tab shows attention while another tab is selected
    Given a second Server with an Unread Session named "Remote completion"
    When I pair with the second Server from the desktop Servers page
    And I show This computer's Sessions from its Server page
    Then This computer is selected and only the second Server tab shows attention
    And the Sessions rail totals 1 across Servers

  Scenario: The Sessions rail totals Unread Sessions on both Servers
    Given a second Server with an Unread Session named "Remote completion"
    And an Unread Session named "Local completion" on This computer
    When I pair with the second Server from the desktop Servers page
    Then the Sessions rail totals 2 across Servers with either tab selected
    And the Dock badge is "2"
    When I reload in the desktop window
    Then the Sessions rail totals 2 across Servers with either tab selected
    And the Dock badge is "2"

  Scenario: The Dock follows Unread and pending Permission on a paired Server
    Given a wide Frame
    And Agent 2 asks permission to edit README.md
    And a second Server with an Unread Session named "Remote completion"
    When I pair with the second Server from the desktop Servers page
    And I show This computer's Sessions from its Server page
    Then the Dock badge is "1"
    When Agent 2 starts "Remote permission" on the second Server
    Then the Dock badge is "2"
    When I open the Session "Remote permission" in the second Server's tab
    Then the Permission request "Edit README.md" opens over the Composer
    And the Dock badge is "2"
    When I answer the Permission request with "Reject"
    Then the Dock badge is "1"
    When I open the Session "Remote completion" in the second Server's tab
    Then the Dock badge is ""

  @needs-focus
  Scenario: An Input notification opens the exact request on the paired Server
    Given a wide Frame
    And Agent 2 asks permission to edit README.md
    And the desktop Notification API is recorded
    When I pair with the second Server from the desktop Servers page
    And I show This computer's Sessions from its Server page
    And Agent 2 starts "Remote permission notification" on the second Server
    Then the desktop records 1 notifications saying "Needs your input"
    When I click the foreground desktop notification
    Then the desktop notification opens its Session in the foreground
    And the Session URL names the second Server
    And the Session URL names the notification's Input request
    And the Permission request "Edit README.md" opens over the Composer

  Scenario: Opening a Started Session from the Feed reaches its paired Server
    Given Agent 1 delegates to a paired Server
    When I pair with the second Server from the desktop Servers page
    And I show This computer's Sessions from its Server page
    And I watch for errors while I switch Servers
    And a Session named "Delegate to the paired Server"
    And I open the started Session "Review delegated work" from the Feed
    Then the Session URL names the second Server
    And no Session failed to open and nothing was thrown
