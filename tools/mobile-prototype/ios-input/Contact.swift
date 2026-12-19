import UIKit

// Diagnostic only. Never change hit testing or redirect touches. No field values.
private var contacts: [[String: Any]] = []
private var recording = false

private func path(_ first: UIView?) -> [[String: Any]] {
  var result: [[String: Any]] = []
  var cursor = first
  while let item = cursor {
    result.append(["kind": NSStringFromClass(type(of:item)), "alpha":item.alpha,
                   "hidden":item.isHidden, "interactive":item.isUserInteractionEnabled])
    cursor = item.superview
  }
  return result
}

private let observeTouches: Bool = {
  let selector = #selector(UIApplication.sendEvent(_:))
  guard let method = class_getInstanceMethod(UIApplication.self, selector) else { return false }
  typealias Send = @convention(c) (UIApplication, Selector, UIEvent) -> Void
  let send = unsafeBitCast(method_getImplementation(method), to: Send.self)
  let observe: @convention(block) (UIApplication, UIEvent) -> Void = { application, event in
    if recording, event.type == .touches {
      for touch in event.allTouches ?? [] where contacts.count < 64 {
        let point = touch.location(in:nil)
        contacts.append(["phase":touch.phase.rawValue, "point":[point.x,point.y],
                         "target":path(touch.view)])
      }
    }
    send(application, selector, event)
  }
  method_setImplementation(method, imp_implementationWithBlock(observe))
  return true
}()

func contactOrder(_ action: String, _ field: UITextField) -> [String: Any] {
  switch action {
  case "begin":
    guard observeTouches else { return ["error":"cannot trace UIKit touches"] }
    contacts.removeAll()
    recording = true
    let bounds = field.convert(field.bounds, to:nil)
    var samples: [[String: Any]] = []
    for y in [0.25, 0.50, 0.80] {
      for x in [0.10, 0.35, 0.50, 0.65, 0.90] {
        let point = CGPoint(x:bounds.minX + bounds.width*x, y:bounds.minY + bounds.height*y)
        let hit = phoneWindows().reversed().lazy.compactMap { $0.hitTest(point, with:nil) }.first
        samples.append(["point":[point.x,point.y], "hit":path(hit).first?["kind"] ?? "none",
                        "inside":hit?.isDescendant(of: field) == true])
      }
    }
    return ["field":path(field), "samples":samples]
  case "end":
    recording = false
    return ["contacts":contacts,"focused":field.isFirstResponder]
  case "focus":
    guard field.window?.isKeyWindow == true, field.canBecomeFirstResponder,
          field.isEnabled else { return ["error":"field unavailable"] }
    return ["accepted":field.becomeFirstResponder()]
  default: return ["error":"unknown contact request"]
  }
}

// Passively count UIKit's real valueChanged events. Do not invoke an action,
// set the control's value, or hold a screen alive after navigation.
private final class SwitchObserver: NSObject {
  static let shared = SwitchObserver()
  weak var tracked: UISwitch?
  var changes: [Bool] = []
  @objc func changed(_ control: UISwitch) {
    if control === tracked { changes.append(control.isOn) }
  }
}

private func switches(_ view: UIView) -> [UISwitch] {
  guard !view.isHidden, view.alpha > 0.01 else { return [] }
  if let item = view as? UISwitch, item.window != nil { return [item] }
  return view.subviews.flatMap(switches)
}

func switchOrder(_ action: String) -> [String: Any] {
  let watch = SwitchObserver.shared
  let matches = phoneWindows().flatMap(switches)
  guard matches.count == 1, let control = matches.first else {
    return ["error":"expected one UISwitch, found \(matches.count)"]
  }
  if action == "begin" {
    guard observeTouches else { return ["error":"no touch observer"] }
    contacts.removeAll()
    recording = true
    watch.changes.removeAll()
    if watch.tracked !== control {
      watch.tracked?.removeTarget(watch, action:#selector(SwitchObserver.changed(_:)), for:.valueChanged)
      watch.tracked = control
      control.addTarget(watch, action:#selector(SwitchObserver.changed(_:)), for:.valueChanged)
    }
  }
  let box = control.convert(control.bounds, to:nil)
  var result: [String: Any] = ["box":[box.minX,box.minY,box.width,box.height],
                             "on":control.isOn, "enabled":control.isEnabled, "changes":watch.changes]
  if action == "end" {
    recording = false
    result["contacts"] = contacts
  }
  return result
}
