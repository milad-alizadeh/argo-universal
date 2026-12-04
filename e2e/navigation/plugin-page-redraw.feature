@web-only
Feature: Plugin Page redraws
  Scenario: A background failure leaves a drill-in page visible on the next visit
    Given Counter draws can fail or wait
    And a wide Frame
    When I open the Counter Plugin
    And I press "Open redraw fixture" on the Plugin page
    Then the Plugin page says "Redraw fixture"
    When I go back to Counter
    And Counter draws begin to fail
    And I press "Open redraw fixture" on the Plugin page
    Then the Server answers with a Counter draw failure
    When I go back to Counter
    And the next Counter draw is held
    And I press "Open redraw fixture" on the Plugin page
    Then the redraw fixture is visible while its draw is still held
    When I go back to Counter
    And the held Counter draw is delivered
    Then the Plugin page shows Counter
    And the redraw fixture is absent
    When I press "Open redraw fixture" on the Plugin page
    Then the Plugin page says "Redraw fixture"
