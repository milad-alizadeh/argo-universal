// Touches, typing and the list of controls, for the app that App.swift runs.
import UIKit

private enum Step { case down, move, up }

private let hand: Int32 = 3, range: Int32 = 1, contact: Int32 = 2, position: Int32 = 4
private let displayField: UInt32 = 11 << 16 | 25

private typealias MakeHand = @convention(c) (
  CFAllocator?, UInt64, Int32, Int32, Int32, Int32, Int32, Double, Double, Double, Double, Double, Bool, Bool, Int32
) -> Pointer
private typealias MakeFinger = @convention(c) (
  CFAllocator?, UInt64, Int32, Int32, Int32, Double, Double, Double, Double, Double, Double, Double, Double,
  Double, Double, Bool, Bool, Int32
) -> Pointer
private let makeHand = function("IOHIDEventCreateDigitizerEvent()", MakeHand.self)
private let makeFinger = function("IOHIDEventCreateDigitizerFingerEventWithQuality()", MakeFinger.self)
private let setField = function("IOHIDEventSetIntegerValue()", (@convention(c) (Pointer, UInt32, Int) -> Void).self)
private let append = function("IOHIDEventAppendEvent()", (@convention(c) (Pointer, Pointer, Int32) -> Void).self)
private let setSender = function("IOHIDEventSetSenderID()", (@convention(c) (Pointer, UInt64) -> Void).self)
private let address = function(
  "BKSHIDEventSetDigitizerInfo()",
  (@convention(c) (Pointer, UInt32, Bool, Bool, CFString?, Double, Float) -> Void).self)
private let release = unsafeBitCast(
  dlsym(UnsafeMutableRawPointer(bitPattern: -2), "CFRelease"), to: (@convention(c) (Pointer) -> Void).self)

private func topWindow(_ point: CGPoint) -> UIWindow? {
  phoneWindows().last { $0.hitTest(point, with: nil) != nil }
}

// A finger as the touch screen's driver reports it, in points. UIKit does the rest: it finds the
// window, the view, SwiftUI's control and every gesture.
private func finger(_ point: CGPoint, _ step: Step) -> Pointer {
  let now = mach_absolute_time()
  let on = step != .up
  let mask = step == .move ? position : range | contact
  let whole = makeHand(nil, now, hand, 0, 0, mask, 0, 0, 0, 0, 0, 0, on, on, 0)
  let part = makeFinger(nil, now, 1, 2, mask, point.x, point.y, 0, 0, 0, 5, 5, 1, 1, 1, on, on, 0)
  setField(whole, displayField, 1)
  setField(part, displayField, 1)
  append(whole, part, 0)
  setSender(whole, 0x8000_0008_1731_9375)
  release(part)
  return whole
}

private func deliver(_ point: CGPoint, _ step: Step) {
  let event = finger(point, step)
  var context: UInt32 = 0
  if let window = topWindow(point) {
    let (ask, name) = send("-[UIWindow _contextId]", (@convention(c) (AnyObject, Selector) -> UInt32).self)
    context = ask(window, name)
  }
  address(event, context, false, false, nil, 0, 0)
  phoneTouch(event)
  release(event)
}

/// A drag of no distance is a tap, and one with a long time is a hold.
func phoneDrag(from: CGPoint, to: CGPoint, seconds: Double, done: @escaping () -> Void) {
  deliver(from, .down)
  phoneBarTouched(from)
  let began = CACurrentMediaTime()
  let moving = Timer(timeInterval: Device.frame, repeats: true) { timer in
    let part = min(1, (CACurrentMediaTime() - began) / seconds)
    let point = CGPoint(x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part)
    if from != to { deliver(point, .move) }
    if part < 1 { return }
    timer.invalidate()
    deliver(point, .up)
    done()
  }
  // Scrolling moves the loop out of its default mode.
  RunLoop.main.add(moving, forMode: .common)
}

private func focused(_ view: UIView) -> UIResponder? {
  if view.isFirstResponder { return view }
  for child in view.subviews {
    if let found = focused(child) { return found }
  }
  return nil
}

func phoneType(_ text: String) -> Bool {
  for window in phoneWindows() {
    guard let field = focused(window) as? UIKeyInput else { continue }
    field.insertText(text)
    return true
  }
  return false
}

private func box(_ node: NSObject) -> CGRect {
  if let view = node as? UIView { return view.convert(view.bounds, to: nil) }
  func ask(_ key: String) -> Any? { node.responds(to: sel_getUid(key)) ? node.value(forKey: key) : nil }
  let inside = (ask("accessibilityFrameInContainerSpace") as? NSValue)?.cgRectValue ?? .zero
  guard !inside.isEmpty, let owner = ask("accessibilityContainer") as? UIView else { return node.accessibilityFrame }
  return owner.convert(inside, to: nil)
}

private let testingChildren = Private.selector("-[UIView _accessibilityUserTestingChildren]")

private struct Listing {
  var rows: [[String: Any]] = []
  var seen = Set<ObjectIdentifier>()
  var kept: [NSObject] = []
  var label: String?
  var matches: [NSObject] = []

  mutating func describe(_ node: NSObject) {
    guard seen.insert(ObjectIdentifier(node)).inserted else { return }
    kept.append(node)
    let view = node as? UIView
    if let view, view.isHidden || view.alpha < 0.01 { return }
    let name = (node as? UIAccessibilityIdentification)?.accessibilityIdentifier ?? ""
    if node.isAccessibilityElement || !name.isEmpty {
      let box = box(node)
      if let label, !box.isEmpty, label == node.accessibilityLabel { matches.append(node) }
      rows.append([
        "id": name, "label": node.accessibilityLabel ?? "", "value": node.accessibilityValue ?? "",
        "type": NSStringFromClass(type(of: node)),
        "box": [box.origin.x, box.origin.y, box.width, box.height],
      ])
    }
    for part in [testingChildren, sel_getUid("accessibilityElements")] where node.responds(to: part) {
      let children = node.perform(part)?.takeUnretainedValue() as? [NSObject]
      for child in children ?? [] { describe(child) }
    }
    for child in view?.subviews ?? [] { describe(child) }
  }
}

func phoneControls() -> [[String: Any]] {
  var listing = Listing()
  for window in phoneWindows() { listing.describe(window) }
  return listing.rows
}

/// iOS publishes its controls when VoiceOver or a test asks. No preference service runs here, so
/// this stays in the process's memory.
func phoneAccessibility() {
  for key in ["ApplicationAccessibilityEnabled", "AccessibilityEnabled", "AutomationEnabled"] {
    CFPreferencesSetAppValue(key as CFString, kCFBooleanTrue, "com.apple.Accessibility" as CFString)
  }
  let on = function("_AXSApplicationAccessibilityEnabled()", (@convention(c) () -> Int32).self)
  fputs("ios-layout: accessibility \(on())\n", stderr)
  let root = ProcessInfo.processInfo.environment["SIMULATOR_ROOT"] ?? ""
  for name in ["UIKit", "SwiftUI"] {
    let bundle = Bundle(path: "\(root)/System/Library/AccessibilityBundles/\(name).axbundle")
    do { try bundle?.loadAndReturnError() } catch { fputs("ios-layout: \(error)\n", stderr) }
    let begin = sel_getUid("accessibilityInitializeBundle")
    if let owner = bundle?.principalClass as AnyObject?, owner.responds(to: begin) { _ = owner.perform(begin) }
  }
}

/// Resolve again on every action so a stale UI element cannot be pressed.
func phoneActivate(_ label: String) -> Bool {
  if label.isEmpty { return false }
  var listing = Listing(label: label)
  for window in phoneWindows() { listing.describe(window) }
  guard listing.matches.count == 1, let node = listing.matches.first else { return false }
  if node.accessibilityTraits.contains(.notEnabled) { return false }
  return node.accessibilityActivate()
}
