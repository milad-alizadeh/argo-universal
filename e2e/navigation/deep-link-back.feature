Feature: Back from a deep-linked page
  @web-only
  Scenario: Back from a Project page opened on its own returns to its list with a clean address
    Given the Project page was opened on its own in a phone Frame
    When I go Back from the page
    Then the phone Frame shows the Projects list with a clean address

  @web-only
  Scenario: Back from a Session page opened on its own returns to Sessions with a clean address
    Given a missing Session was opened on its own in a phone Frame
    Then a toast says "No Session missing" and then dismisses
    When I go Back from the page
    Then the phone Frame shows the Sessions list with a clean address

  @web-only
  Scenario: Back from a Plugin row opened on its own returns to its list with a clean address
    Given the Plugin row "Add CSV export" was opened on its own in a phone Frame
    When I go Back from the page
    Then the phone Frame shows the Issues list with a clean address

  @web-only
  Scenario: One browser Back returns from a Project to Projects
    Given a wide Frame
    When I open Settings
    And I open the Projects
    And I open the Server's Project
    Then the Project page shows its folder
    When I go Back in the browser
    Then the browser has returned to "/settings/projects"

  @web-only
  Scenario: One browser Back leaves Settings' first page
    Given a wide Frame
    Then the wide Frame shows no Session beside the Sessions list
    When I open Settings
    Then the wide Frame shows Accounts beside the Settings list
    When I go Back in the browser
    Then the wide Frame shows no Session beside the Sessions list

  @web-only
  Scenario: One press of the band Back leaves a Plugin page opened by address
    Given a wide Frame
    Then the wide Frame shows no Session beside the Sessions list
    When I open the Plugin row "Add CSV export" by address
    And I press Back in the band
    Then the wide Frame shows no Session beside the Sessions list
