Feature: Archive a Session
  Scenario: Undo keeps uncommitted work in the Session's Checkout
    Given a Session named "Check the live list"
    And an uncommitted file in the Session's Checkout
    When I archive the Session "Check the live list" from its row
    And I confirm the archive after the Checkout warning
    Then the Sessions list no longer shows the live Session
    And a toast announces the archive and offers Undo
    And the Session page is read-only instead of showing the Composer
    When I undo the archive
    Then the live Session remains in the list
    And the uncommitted file remains in the Session's Checkout

  Scenario: The Archived filter opens an archived Session's read-only Feed
    Given a Session named "Check the live list"
    When I archive the Session "Check the live list" from its row
    And I filter Sessions to "Archived"
    Then the Archived filter shows the Session "Check the live list"
    When I open the archived Session "Check the live list"
    Then the Session page is read-only instead of showing the Composer

  Scenario: Archive waits for the Turn to end
    Given a wide Frame
    When I start a Session named "Check the live list" that waits for input
    Then the Session "Check the live list" offers Rename but not Archive

  Scenario Outline: Undo offers to resume the Schedule paused by archive
    Given a Session named "Check the live list"
    And the Session has an active Schedule and a manually paused Schedule
    When <archive>
    And I undo the archive
    Then both Schedules are paused and Resume is offered
    When I resume the Schedule after Undo
    Then only the manually paused Schedule stays paused

    Examples:
      | archive                                                  |
      | I archive the Session "Check the live list" from its row |
      | I archive the open Session from its header               |
