Feature: Link previews in the Feed
  @web-only
  Scenario: Hover reuses the video preview already shown in the Feed
    Given a wide Frame
    And the Server returns a video preview with the title "A guide to testing"
    And a New Session with Agent 1
    When I send the prompt "[the video](https://youtu.be/testing1234)"
    Then the Feed shows the preview title "A guide to testing"
    When I hover the video link in the Feed
    Then the Link preview shows "A guide to testing" after one Server read
