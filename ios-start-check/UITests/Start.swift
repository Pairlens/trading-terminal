import XCTest

/// Adds a page to the Home Screen the way a person does, and opens it from there.
final class Start: XCTestCase {
  let out = URL(fileURLWithPath: "/tmp/ios-start")
  let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
  let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
  let web = XCUIApplication(bundleIdentifier: "com.apple.webapp")
  var n = 0

  func note(_ s: String) {
    let line = "\(Date().timeIntervalSince1970) \(s)\n"
    let f = out.appendingPathComponent("notes.txt")
    if let h = try? FileHandle(forWritingTo: f) { h.seekToEndOfFile(); h.write(line.data(using: .utf8)!); try? h.close() }
    else { try? line.write(to: f, atomically: true, encoding: .utf8) }
  }
  func look(_ name: String, _ app: XCUIApplication? = nil) {
    n += 1
    let s = String(format: "%02d-%@", n, name)
    try? XCUIScreen.main.screenshot().pngRepresentation.write(to: out.appendingPathComponent(s + ".png"))
    if let app { try? app.debugDescription.write(to: out.appendingPathComponent(s + ".txt"), atomically: true, encoding: .utf8) }
  }
  /// The first thing on screen with one of these names.
  func find(_ app: XCUIApplication, _ names: [String], wait: TimeInterval = 6) -> XCUIElement? {
    let end = Date().addingTimeInterval(wait)
    repeat {
      for name in names {
        for q in [app.buttons, app.cells, app.menuItems, app.staticTexts, app.otherElements] {
          let e = q.matching(NSPredicate(format: "label ==[c] %@ OR identifier ==[c] %@", name, name)).firstMatch
          if e.exists { return e }
        }
      }
      usleep(300_000)
    } while Date() < end
    return nil
  }
  func press(_ app: XCUIApplication, _ names: [String], _ what: String) {
    guard let e = find(app, names) else { look("missing-" + what, app); return }
    note("press \(what): \(e.label)")
    if e.isHittable { e.tap() } else { e.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() }
    sleep(2)
  }

  /// Until the page has come: before that the menu has no Share.
  func pageIsHere(_ limit: TimeInterval = 45) {
    let end = Date().addingTimeInterval(limit)
    let loading = safari.buttons.matching(NSPredicate(format: "identifier == 'StopButton'")).firstMatch
    sleep(4)
    while loading.exists && Date() < end { sleep(1) }
    sleep(3)
  }
  func openShare(_ name: String) {
    for go in 1...3 {
      if find(safari, ["Share", "ShareButton"], wait: 1) == nil {
        press(safari, ["MoreMenuButton", "More", "Page Menu", "PageFormatMenuButton"], "menu \(go)")
        look(name + "-menu", safari)
      }
      if let e = find(safari, ["Share", "ShareButton"], wait: 8) {
        note("press share: \(e.label)")
        if e.isHittable { e.tap() } else { e.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() }
        sleep(3); return
      }
      safari.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.12)).tap(); sleep(3)
    }
    look("missing-share", safari)
  }

  func testStart() throws {
    continueAfterFailure = true
    let urls = try String(contentsOf: out.appendingPathComponent("urls.txt"), encoding: .utf8).split(separator: "\n").map(String.init)
    XCUIDevice.shared.system.open(URL(string: "http://localhost:4180/warm")!)
    _ = safari.wait(for: .runningForeground, timeout: 40)
    find(safari, ["Continue", "Not Now"], wait: 5)?.tap()
    pageIsHere()
    look("warm", safari)
    press(safari, ["MoreMenuButton", "More", "Page Menu"], "menu once")
    safari.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.12)).tap(); sleep(2)
    for line in urls {
      let part = line.split(separator: " ").map(String.init)
      let (name, url) = (part[0], part[2])
      XCUIDevice.shared.system.open(URL(string: url)!)
      _ = safari.wait(for: .runningForeground, timeout: 20)
      pageIsHere()
      look(name + "-safari")
      openShare(name)
      look(name + "-share")
      if find(safari, ["Add to Home Screen"], wait: 4) == nil {
        press(safari, ["View More", "More", "Show More"], "view more")
        if find(safari, ["Add to Home Screen"], wait: 2) == nil { safari.swipeUp(); sleep(1) }
        look(name + "-share2", safari)
      }
      press(safari, ["Add to Home Screen"], "add to home")
      sleep(5)
      let field = safari.textFields.firstMatch
      if field.exists { field.tap(); if let old = field.value as? String { field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: old.count)) }; field.typeText(name) }
      look(name + "-add")
      press(safari, ["Add"], "add")
      sleep(5)
      look(name + "-home")
    }
    XCUIDevice.shared.press(.home); sleep(2)
    for line in urls {
      let part = line.split(separator: " ").map(String.init)
      let name = part[0]
      for round in 1...(Int(part[1]) ?? 1) {
        XCUIDevice.shared.press(.home); sleep(1); XCUIDevice.shared.press(.home); sleep(1)
        let icon = board.icons[name]
        for _ in 0..<4 where !(icon.exists && icon.isHittable) { board.swipeLeft(); sleep(1) }
        guard icon.exists else { look(name + "-no-icon", board); break }
        if round == 1 { look(name + "-icon") }
        icon.tap()
        note("opened \(name) \(round)")
        sleep(9)
        look("\(name)-open-\(round)", round == 1 ? web : nil)
        XCUIDevice.shared.press(.home); sleep(1)
        web.terminate(); sleep(2)
      }
    }
  }
}
