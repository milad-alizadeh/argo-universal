Feature: Warm Simulator status

  @web-only
  Scenario: A revisited Simulator keeps its device while waiting for fresh status
    Given a Session named "Check the Simulator"
    And a phone Frame
    And the Simulator can delay its status
    When I open the Session "Check the Simulator"
    And I show the Simulator
    Then the Simulator shows its selected device and skin
    When I revisit "Check the Simulator" with the Simulator status held
    And I show the Simulator
    Then the Simulator shows its selected device and skin
    And the held Simulator does not send input
    When the Simulator reports that it is reconnecting
    Then the Simulator reports the reconnect without sending input
    When the Simulator reports that the Agent is driving again
    Then the Simulator accepts a touch and the person holds control

  @web-only
  Scenario: A cached empty Simulator waits before opening a device
    Given a Session named "Revisit an empty Simulator"
    And a phone Frame
    And an empty Simulator can delay its status
    When I open the Session "Revisit an empty Simulator"
    And I reopen "Revisit an empty Simulator" from the Feed with Simulator status held
    And I show the Simulator
    Then the held empty Simulator does not open a device
    When the current Simulator reports an already open device
    Then the Simulator shows its selected device and skin
    And the Simulator has made no open requests
    When the current Simulator reports that no device is open
    Then the Simulator has made one automatic open request
