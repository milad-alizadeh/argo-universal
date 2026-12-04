Feature: Link previews in the Feed
  @web-only
  Scenario: Hover reuses the video preview already shown in the Feed
    Given a wide Frame
    And the Server returns a video preview with the title "A guide to testing"
    And a New Session with Agent 1
    When I send the prompt "[the video](https://youtu.be/testing1234)"
    Then the Feed shows the preview title "A guide to testing"
    When I hover the "the video" link in the Feed
    Then the Link preview shows "A guide to testing" after one Server read

  @web-only
  Scenario Outline: The URL tooltip remains when the Server cannot draw a card
    Given a wide Frame
    And the Server returns a preview "<answer>"
    And a New Session with Agent 1
    When I send the prompt "[the guide](https://example.com/guide)"
    And I hover the "the guide" link in the Feed
    Then the URL tooltip stays visible after the Server reply

    Examples:
      | answer |
      | null   |
      | error  |
