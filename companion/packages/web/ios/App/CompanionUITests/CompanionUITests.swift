import XCTest
import UIKit

// Run on a fresh Simulator against the isolated test build. No sign-in or
// network delivery takes place. Only synthetic invitation values are used.
final class CompanionUITests: XCTestCase {
    let app = XCUIApplication()
    let token = String(repeating: "DEMO1234", count: 8)
    let group = String(repeating: "a", count: 24)

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        XCUIDevice.shared.orientation = .portrait
        app.launch()
    }

    private func label(_ part: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS[c] %@", part)).firstMatch
    }

    private func invitationForm() {
        let open = label("Open an invitation")
        XCTAssertTrue(open.waitForExistence(timeout: 45))
        open.tap()
        XCTAssertTrue(label("Use invitation").waitForExistence(timeout: 6))
    }

    func testRegistrationForm() {
        invitationForm()
        let input = app.webViews.textFields["Invitation link, message or invitation code"]
        XCTAssertTrue(input.waitForExistence(timeout: 8))
        input.tap()
        input.typeText(token)
        label("Use invitation").tap()
        XCTAssertTrue(label("Code recognised").waitForExistence(timeout: 10))
        label("Remove invitation").tap()
        XCTAssertTrue(label("Open an invitation").waitForExistence(timeout: 6))
    }

    func testInvitationOnLaunchAndResume() throws {
        guard #available(iOS 16.4, *) else { throw XCTSkip("URL opening needs iOS 16.4") }
        let url = try XCTUnwrap(URL(string: "com.halloinge.companion://invite/" + group + "/" + token))
        XCTAssertTrue(label("Open an invitation").waitForExistence(timeout: 45))
        app.open(url)
        XCTAssertTrue(label("accept the invitation").waitForExistence(timeout: 12))
        app.terminate()
        app.open(url)
        XCTAssertTrue(label("accept the invitation").waitForExistence(timeout: 45))
    }

    func testReturnFromBackground() {
        invitationForm()
        XCUIDevice.shared.press(.home)
        app.activate()
        XCTAssertTrue(label("Use invitation").waitForExistence(timeout: 12))
    }

    func testTabletLayout() throws {
        guard UIDevice.current.userInterfaceIdiom == .pad else { throw XCTSkip("Tablet only") }
        invitationForm()
        XCUIDevice.shared.orientation = .landscapeLeft
        defer { XCUIDevice.shared.orientation = .portrait }
        XCTAssertTrue(label("Use invitation").waitForExistence(timeout: 8))
        XCTAssertGreaterThan(app.frame.width, app.frame.height)
    }
}
