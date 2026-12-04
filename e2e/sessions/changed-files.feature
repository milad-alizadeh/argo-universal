Feature: Changed files on live data
  Scenario Outline: Reviewing an edit before its Turn ends with Agent <agent> in a <frame> Frame with <theme> appearance
    Given the App follows a <theme> system appearance
    And a <frame> Frame
    And the Project has a committed greeting
    And Agent <agent> edits a file and keeps its Turn running
    And a New Session with Agent <agent>
    When I send the prompt "Update the greeting"
    Then the changed-files entry shows 0 files while the Turn runs
    When the Agent edits the greeting
    Then the changed-files entry shows 1 file while the Turn runs
    When I open the changed files
    Then the changed greeting diff opens while the Turn runs
    When I review the Frame's file comparison
    Then the changed greeting diff opens while the Turn runs
    When I stop the Turn

    Examples:
      | agent | frame | theme |
      | 1     | wide  | light |
      | 2     | phone | dark  |

  Scenario: Create PR sends a Prompt and preserves the Composer draft
    Given a wide Frame
    And the Project has a committed greeting
    And Agent 1 edits a file and keeps its Turn running
    And a New Session with Agent 1
    When I send the prompt "Update the greeting"
    And the Agent edits the greeting
    Then the changed-files entry shows 1 file while the Turn runs
    When I stop the Turn
    And I type "Keep this draft" in the Message box
    And I press Create PR in the Workbench
    Then the Agent receives a Prompt to open and attach the pull request
    And the Message box shows "Keep this draft"

  Scenario: A shorter diff page continues at the Server's cursor
    Given the Server returns a shorter first diff page
    And a wide Frame
    And the Project has a committed greeting
    And Agent 1 edits a file and keeps its Turn running
    And a New Session with Agent 1
    When I send the prompt "Update the greeting"
    And the Agent edits the greeting
    Then the changed-files entry shows 1 file while the Turn runs
    When I open the changed files
    Then the header waits for the first greeting diff
    When I scroll and resize while the next diff page is pending
    Then both greeting diff pages appear
    When I close the Changes Inspector and hold fresh diff replies
    And I stop the Turn
    And I open the changed files
    Then both cached greeting diff pages appear before the refresh answers

  Scenario: The Changes Inspector reads the remaining files while retaining the comparison total
    Given the Checkout reads are recorded
    And a wide Frame
    And the Project has a committed greeting
    And Agent 1 edits a file and keeps its Turn running
    And a New Session with Agent 1
    When I send the prompt "Update the greeting"
    And 64 files are added to the Checkout
    And the Agent edits the greeting
    Then the changed-files entry shows 65 files while the Turn runs
    When I open the Changes Inspector for 65 files
    Then the last changed file appears from the next Server page
    When I stop the Turn

  Scenario: A Prompt and Plan do not reread the Checkout
    Given the Checkout reads are recorded
    And a wide Frame
    And the Project has a committed greeting
    And Agent 1 plans an edit and waits
    And a New Session with Agent 1
    When I send the prompt "Update the greeting"
    And the Agent sends the Plan after the initial Checkout read
    Then the Plan arrives without rereading the Checkout
    When I stop the Turn

  Scenario: The Inspector catches up after an external edit during a Connection drop
    Given a wide Frame
    And the Project has a committed greeting
    And Agent 1 edits a file and keeps its Turn running
    And a New Session with Agent 1
    When I send the prompt "Update the greeting"
    And the Agent edits the greeting
    Then the changed-files entry shows 1 file while the Turn runs
    When I open the changed files
    Then the changed greeting diff opens while the Turn runs
    When an external edit changes the greeting while the Server is down
    Then the Inspector shows the external greeting after reconnection

  Scenario: The Inspector catches up to edits while a diff refresh is pending
    Given the Checkout reads are recorded
    And a wide Frame
    And the Project has a committed greeting
    And Agent 1 revises a greeting twice when released
    And a New Session with Agent 1
    When I send the prompt "Update the greeting"
    And the Agent edits the greeting
    Then the changed-files entry shows 1 file while the Turn runs
    When I open the changed files
    Then the changed greeting diff opens while the Turn runs
    When I hold the first greeting revision's diff reply
    And the Agent writes the second greeting revision before the first reply arrives
    Then the Inspector shows the second greeting revision after the held reply is delivered
    When I stop the Turn
