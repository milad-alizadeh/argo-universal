Feature: MCP servers in Settings
  @mcp-sentry
  Scenario: Connect Sentry, see its account and disconnect it
    Given a wide Frame
    When I open Sentry in the MCP servers settings
    Then Sentry is not connected
    When I connect Sentry
    Then Sentry is connected as "ada@example.test"
    When I disconnect Sentry
    Then Sentry is disconnected and confirmed it revoked the sign-in
