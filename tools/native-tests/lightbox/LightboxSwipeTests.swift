import XCTest

final class LightboxSwipeTests: XCTestCase {
    func testSwipesInBothDirectionsFromMiddleAttachment() {
        continueAfterFailure = false
        let app = XCUIApplication(bundleIdentifier: "dev.argo.app")
        app.activate()
        let thumbnail = app.buttons["Open image, green.png"]
        guard thumbnail.waitForExistence(timeout: 45) else {
            XCTFail("The three-image Feed fixture did not open. Visible buttons: " + app.buttons.allElementsBoundByIndex.map(\.label).joined(separator: ", "))
            return
        }
        thumbnail.tap()
        let close = app.buttons["Close"]
        XCTAssertTrue(close.waitForExistence(timeout: 5))

        let left = app.coordinate(withNormalizedOffset: CGVector(dx: 0.18, dy: 0.5))
        let right = app.coordinate(withNormalizedOffset: CGVector(dx: 0.82, dy: 0.5))
        let center = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        func visible(_ name: String) {
            let image = app.images[name]
            let onScreen = NSPredicate { _, _ in
                image.exists && image.frame.contains(center.screenPoint)
            }
            let expectation = XCTNSPredicateExpectation(predicate: onScreen, object: nil)
            XCTAssertEqual(XCTWaiter.wait(for: [expectation], timeout: 4), .completed, "Expected \(name) on screen")
        }

        visible("green.png")
        right.press(forDuration: 0.05, thenDragTo: left, withVelocity: .fast, thenHoldForDuration: 0)
        visible("blue.png")
        left.press(forDuration: 0.05, thenDragTo: right, withVelocity: .fast, thenHoldForDuration: 0)
        visible("green.png")
        left.press(forDuration: 0.05, thenDragTo: right, withVelocity: .fast, thenHoldForDuration: 0)
        visible("red.png")
    }
}
