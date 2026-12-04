Feature: Inspector width
  @web-only
  Scenario: The Frame keeps the width when an Inspector drag finishes
    Given Inspector width storage contains a width saved by an older App
    And a wide Frame
    And Sessions named "Plan the release" and "Fix the login test"
    When I open the Session "Plan the release"
    And I press the Plugin card "Counter card"
    Then the Inspector opens at the width saved by the older App
    When I drag the Inspector divider without releasing it
    Then the Inspector follows the drag without saving it
    When I release the Inspector divider
    Then the Frame saves the dragged width once
    When I open Settings
    And I close the Settings modal
    Then the Inspector uses the dragged width
    When I open the Session "Fix the login test"
    And I press the Plugin card "Counter card"
    Then the Inspector uses the dragged width
    When I reload the App and open the Session "Plan the release"
    And I press the Plugin card "Counter card"
    Then the Inspector uses the dragged width
