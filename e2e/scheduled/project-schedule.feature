Feature: Project Schedules
  Scenario Outline: A new Project Schedule opens its one Session in a <frame> Frame
    Given a <frame> Frame
    When I open Scheduled
    And I create a Schedule with instructions "Check the nightly build"
    Then the Schedule opens its task Session with "Check the nightly build" in its Feed
    When I reopen the Schedule "Check the nightly build" from its list
    Then Scheduled returns to the same task Session

    Examples:
      | frame |
      | wide  |
      | phone |

  @web-only
  Scenario: A new Schedule uses the last Session without reading during navigation
    Given Session snapshots are recorded for Schedule creation
    And another Project has a Session
    And a Session row named "Main work" on a wide Frame
    When I open the Session "Main work"
    And I hold Session snapshot replies
    And I open the Session "Support work"
    Then no Session snapshot was requested for Schedule creation
    When I open Scheduled
    And I open the New Schedule form
    Then the form waits for the selected Session
    When I release the selected Session snapshot
    Then the new Schedule uses Project "support-bot" and Agent 2

  @web-only
  Scenario: A new Schedule offers the regular form when the last Session no longer exists
    Given Session snapshots are recorded for Schedule creation
    And another Project has a Session
    And a Session row named "Main work" on a wide Frame
    When I open the Session "Support work"
    And the Server cannot find the last Session
    And I open Scheduled
    And I open the New Schedule form
    Then the new Schedule offers the regular form without the missing Session's defaults
