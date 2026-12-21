import UIKit

// Return only shape, focus and equality to the driver's expectation. Never export field text.
private func fields(_ view: UIView) -> [UITextField] {
  guard !view.isHidden else { return [] }
  if let field = view as? UITextField, !field.isSecureTextEntry, !field.bounds.isEmpty { return [field] }
  return view.subviews.flatMap(fields)
}

private func selection(_ field: UITextField) -> [Int] {
  guard let range = field.selectedTextRange else { return [] }
  return [range.start, range.end].map { field.offset(from: field.beginningOfDocument, to: $0) }
}

private func describe(_ field: UITextField, _ expected: String?) -> [String: Any] {
  let rect = field.convert(field.bounds, to: nil)
  return ["kind": NSStringFromClass(type(of: field)), "keyboard": field.keyboardType.rawValue,
          "focused": field.isFirstResponder, "matches": expected != nil && (field.text ?? "") == expected,
          "length": (field.text ?? "").utf16.count, "selection": selection(field),
          "box": [rect.minX, rect.minY, rect.width, rect.height]]
}

func editorOrder(_ order: [String: Any]) -> [String: Any] {
  if let action = order["switch"] as? String { return switchOrder(action) }
  if let motion = order["motion"] as? String { return motionOrder(motion) }
  if order["presentation"] != nil {
    var waiting = false
    var dialogs = 0
    for window in phoneWindows() {
      var controller = window.rootViewController
      while let current = controller {
        if current is UIAlertController {
          dialogs += 1
          if current.title == "Waiting for approval", current.viewIfLoaded?.window != nil,
             !current.isBeingPresented, !current.isBeingDismissed, current.transitionCoordinator == nil {
            waiting = true
          }
        }
        controller = current.presentedViewController
      }
    }
    return ["waiting":waiting, "dialogs":dialogs]
  }
  let visible = phoneWindows().flatMap(fields)
  if let contact = order["contact"] as? String, let keyboard = order["keyboard"] as? Int {
    let targets = visible.filter { $0.keyboardType.rawValue == keyboard }
    guard targets.count == 1, let field = targets.first else { return ["error":"ambiguous editor"] }
    return contactOrder(contact, field)
  }
  let expected = order["expected"] as? String
  guard let action = order["action"] as? String else {
    return ["fields": visible.map { describe($0, expected) }]
  }
  guard let keyboard = order["keyboard"] as? Int else { return ["error":"keyboard required"] }
  let matches = visible.filter { $0.keyboardType.rawValue == keyboard }
  guard matches.count == 1, let field = matches.first, field.isFirstResponder else {
    return ["error":"target not uniquely focused"]
  }
  guard let before = order["before"] as? String, before == (field.text ?? ""),
        let caret = order["caret"] as? [Int], selection(field) == caret else {
    return ["error":"stale editor"]
  }
  switch action {
  case "select", "replace":
    guard let span = order["span"] as? [Int], span.count == 2,
          0 <= span[0], span[0] <= span[1], span[1] <= before.utf16.count,
          Range(NSRange(location: span[0], length: span[1]-span[0]), in: before) != nil,
          let start = field.position(from: field.beginningOfDocument, offset: span[0]),
          let end = field.position(from: field.beginningOfDocument, offset: span[1]),
          let range = field.textRange(from: start, to: end) else { return ["error":"invalid UTF-16 range"] }
    let replacement = order["text"] as? String
    if action == "replace", replacement?.isEmpty != false { return ["error":"missing replacement"] }
    field.selectedTextRange = range
    guard selection(field) == span else { return ["error":"selection refused"] }
    if action == "replace", let replacement { field.insertText(replacement) }
  case "insert":
    guard let text = order["text"] as? String, !text.isEmpty else { return ["error":"text required"] }
    field.insertText(text)
  case "delete": field.deleteBackward()
  default: return ["error":"unknown editor action"]
  }
  return ["editor": describe(field, expected)]
}

// An immediate UITextField value can be rolled back by the next SwiftUI update.
// Observe the same focused field through two host display updates before reporting it.
private final class PendingEdit: NSObject {
  let reply: ([String: Any]) -> Void
  let keyboard: Int
  let expected: String
  let caret: [Int]
  let began: CFTimeInterval
  let accepted: Double
  var frames = 0
  var stable = 0
  var link: CADisplayLink?

  init(_ order: [String: Any], _ selection: [Int], _ start: CFTimeInterval, _ done: @escaping ([String: Any]) -> Void) {
    reply = done
    keyboard = order["keyboard"] as! Int
    expected = order["expected"] as! String
    caret = selection
    began = start
    accepted = (CACurrentMediaTime() - start) * 1000
    super.init()
    link = CADisplayLink(target: self, selector: #selector(tick))
    link?.add(to: .main, forMode: .common)
  }

  @objc func tick() {
    frames += 1
    let current = phoneWindows().flatMap(fields).filter { $0.keyboardType.rawValue == keyboard }
    guard current.count == 1, let field = current.first, field.isFirstResponder else {
      return finish(["error":"editor lost focus"])
    }
    stable = (field.text ?? "") == expected && selection(field) == caret ? stable + 1 : 0
    if stable == 2 {
      finish(["editor":describe(field, expected), "frames":frames, "acceptedMs":accepted])
    } else if CACurrentMediaTime() - began > 1 {
      finish(["error":"editor did not retain the requested change"])
    }
  }

  private func finish(_ result: [String: Any]) {
    link?.invalidate()
    link = nil
    reply(result)
  }
}

func editAndObserve(_ order: [String: Any], _ reply: @escaping ([String: Any]) -> Void) {
  let start = CACurrentMediaTime()
  let result = editorOrder(order)
  guard order["expected"] is String, let editor = result["editor"] as? [String: Any],
        let caret = editor["selection"] as? [Int] else { return reply(result) }
  _ = PendingEdit(order, caret, start, reply)
}
