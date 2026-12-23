import XCTest

final class SmokeTests: XCTestCase {
    func testAcknowledgedNativeNoteSurvivesAppRelaunch() {
        continueAfterFailure = false
        let app = XCUIApplication(bundleIdentifier: "app.synkies.iphone")
        app.launch()
        let create = app.buttons["New note"].firstMatch
        XCTAssertTrue(create.waitForExistence(timeout: 10), app.debugDescription)
        create.tap()

        let editor = app.textViews["Note text"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 10), app.debugDescription)
        editor.tap()
        let source = "Synthetic iPhone SQLite relaunch " + UUID().uuidString
        editor.typeText(source)
        XCTAssertTrue(app.staticTexts["Saved on this device"].firstMatch.waitForExistence(timeout: 10))
        app.buttons["Save and close note"].firstMatch.tap()

        let card = app.buttons.containing(NSPredicate(format: "label CONTAINS %@", source)).firstMatch
        XCTAssertTrue(card.waitForExistence(timeout: 10), app.debugDescription)
        app.terminate()
        app.launch()
        XCTAssertTrue(card.waitForExistence(timeout: 10), app.debugDescription)
        card.tap()
        XCTAssertTrue(editor.waitForExistence(timeout: 10), app.debugDescription)
        XCTAssertEqual(editor.value as? String, source)
        let screenshot = XCTAttachment(screenshot: app.screenshot())
        screenshot.name = "Native iPhone acknowledged note after relaunch"
        screenshot.lifetime = .keepAlways
        add(screenshot)
    }
}
