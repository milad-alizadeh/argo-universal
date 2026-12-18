import UIKit

// Return only shape, focus and equality to the driver's expectation. Never export field text.
private func fields(_ view: UIView) -> [UITextField] {
  guard !view.isHidden, view.alpha > 0 else { return [] }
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
  let visible = phoneWindows().flatMap(fields)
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
  case "select":
    guard let span = order["span"] as? [Int], span.count == 2,
          0 <= span[0], span[0] <= span[1], span[1] <= before.utf16.count,
          Range(NSRange(location: span[0], length: span[1]-span[0]), in: before) != nil,
          let start = field.position(from: field.beginningOfDocument, offset: span[0]),
          let end = field.position(from: field.beginningOfDocument, offset: span[1]),
          let range = field.textRange(from: start, to: end) else { return ["error":"invalid UTF-16 range"] }
    field.selectedTextRange = range
  case "insert":
    guard let text = order["text"] as? String, !text.isEmpty else { return ["error":"text required"] }
    field.insertText(text)
  case "delete": field.deleteBackward()
  default: return ["error":"unknown editor action"]
  }
  return ["editor": describe(field, expected)]
}
