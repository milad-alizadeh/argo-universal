Feature: Web App warning diagnostics
  # ARGO_E2E_WEB_DIAGNOSTICS=1 pnpm --dir e2e test:web navigation/web-warning-diagnostics --workers=1
  # The normal web export still checks the UI, scrolling, and Connection behavior.

  @web-only
  Scenario: Back from a Plugin detail uses the route stack without a render-time warning
    Given the web App diagnostics are recorded
    And a phone Frame
    When I open the Issues Plugin
    And I open the Plugin row "Add CSV export"
    Then the Plugin page heading reads "Add CSV export"
    When I press Back in the page header
    Then the Plugin row "Sync fails on large repos" is shown
    And the development App has no render-time Back warning

  @web-only
  Scenario: Measure the Sessions List pool on a wide Frame
    Given the web App diagnostics are recorded
    And a wide Frame
    And more long-list Sessions than fit one page
    Then the Sessions row heights are recorded
    When I fling the Sessions list to the end
    Then the Sessions list shows the oldest Session
    And the Sessions row heights are recorded
    And the web App diagnostics are reported
    And the development App does not allocate containers on demand

  @web-only
  Scenario: Measure the Sessions List pool on a narrow Frame
    Given the web App diagnostics are recorded
    And a phone Frame
    And more long-list Sessions than fit one page
    Then the Sessions row heights are recorded
    When I fling the Sessions list to the end
    Then the Sessions list shows the oldest Session
    And the Sessions row heights are recorded
    And the web App diagnostics are reported
    And the development App does not allocate containers on demand

  @web-only
  Scenario: Measure App Connections through a deliberate Server restart
    Given the web App diagnostics are recorded
    And a wide Frame
    And Agent 1 supplies an unfinished command
    And a New Session with Agent 1
    When I send the prompt "Run the checks"
    And the command is running in the Feed
    And the Engine stays stopped for five seconds
    Then the Feed keeps the prompt and catches up to the stopped command
    And the web App diagnostics are reported
    And the web App replaces one live Connection after the Server stops

  @web-only
  Scenario: Measure the long Feed pool while reading history on a wide Frame
    Given the web App diagnostics are recorded
    And a wide Frame
    And Agent 1 supplies a long Feed history
    And a New Session with Agent 1
    When I send the prompt "Build a long history"
    And I reopen the stored long Feed
    Then the Feed opens at its newest history message
    And the Feed row heights are recorded
    When I scroll the Feed to its oldest message
    Then the Feed shows its oldest history message
    And the Feed row heights are recorded
    And the web App diagnostics are reported
    And the development App does not allocate containers on demand
