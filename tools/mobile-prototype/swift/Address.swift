import SwiftUI
import ExpoModulesCore

extension ExpoSwiftUI { protocol FocusableView { func forceResignFirstResponder() } }
final class ObservableState: ObservableObject {
  @Published var value: Any
  init(value: Any) { self.value = value }
}
struct WorkletCallback {
  func invoke(arguments: [Any?]) { fatalError("Worklets unavailable") }
}
// The plain placeholder uses TextFieldProps.placeholder, never a custom slot.
struct UnsupportedSlot {
  struct Child { let childView: Any }
  var children: [Child]? { fatalError("Styled placeholder unavailable") }
}
extension AnyView { var props: UnsupportedSlot { fatalError("No placeholder slot") } }
struct TextView { func buildText() -> Text { fatalError("No placeholder slot") } }

private var field: TextFieldView?
private var host: NSHostingView<AnyView>?
private var focusEvents = [Int32]()
private var submitted = 0
private var focused = false
private var savedSelection: (String, NSRange)?

private func currentEditor() -> NSTextView? {
  guard let editor = host?.window?.firstResponder as? NSTextView, editor.isFieldEditor,
        field?.props.text.value as? String == editor.string else { return nil }
  return editor
}

@_cdecl("swift_selection")
public func swiftSelection(_ out: UnsafeMutablePointer<Int32>) -> Int32 {
  guard focused, let editor = currentEditor() else { return 0 }
  out[0] = Int32(editor.selectedRange.location)
  out[1] = Int32(editor.selectedRange.length)
  return 1
}

private func restoreSelection() {
  guard let (text, range) = savedSelection, let editor = currentEditor(),
        text == editor.string, let indices = Range(range, in: text) else { return }
  let start = text.distance(from: text.startIndex, to: indices.lowerBound)
  field?.setSelection(start:start, end:start + text[indices].count)
  editor.selectedRange = range
  savedSelection = nil
}

@_cdecl("expo_address")
public func expoAddress(_ surface: UnsafeRawPointer?, _ y: Double, _ hint: UnsafePointer<CChar>,
                        _ value: UnsafePointer<CChar>, _ edit: @escaping @convention(c) (UnsafePointer<CChar>) -> Void,
                        _ wake: @escaping @convention(c) () -> Void) {
  guard let surface else {
    field?.forceResignFirstResponder()
    host?.removeFromSuperview()
    host = nil
    field = nil
    focusEvents.removeAll()
    focused = false
    savedSelection = nil
    submitted = 0
    return
  }
  if let field {
    host?.frame.origin.y = y
    if field.props.text.value as? String != String(cString: value) { field.setText(String(cString: value)) }
    return
  }
  let parent = Unmanaged<NSView>.fromOpaque(surface).takeUnretainedValue()
  let props = TextFieldProps()
  props.placeholder = String(cString: hint)
  props.text.value = String(cString: value)
  props.onTextChange.change = { text in
    fputs("source Expo TextField change\n", stderr)
    text.withCString(edit)
    wake()
  }
  props.onFocusChange.focus = { flag in
    focused = flag
    if flag { restoreSelection() }
    focusEvents.append(flag ? 1 : 0)
    wake()
    fputs("source Expo TextField focus \(flag)\n", stderr)
  }
  props.onSelectionChange.selectRange = { start, end in
    fputs("source Expo TextField selection \(start) \(end)\n", stderr)
  }
  let view = TextFieldView(props: props)
  field = view
  let body = view.textFieldStyle(.plain).font(.system(size:16))
    .accessibilityLabel("Address").environment(\.colorScheme,.light)
    .onSubmit {
      submitted += 1
      wake()
      fputs("source Expo TextField return observed\n", stderr)
    }
  let mounted = NSHostingView(rootView: AnyView(body))
  mounted.frame = CGRect(x:32,y:y,width:325,height:30)
  host = mounted
  parent.addSubview(mounted)
  mounted.layoutSubtreeIfNeeded()
  fputs("source Expo TextFieldView.swift mounted\n", stderr)
}

@_cdecl("address_focus_event")
public func addressFocusEvent() -> Int32 {
  if !focusEvents.isEmpty { return focusEvents.removeFirst() }
  if submitted > 0 { submitted -= 1; return 2 }
  return -1
}

@_cdecl("address_command")
public func addressCommand(_ op: Int32, _ value: UnsafePointer<CChar>?) -> Int32 {
  guard let field, let window = host?.window else { return 0 }
  if op == 1 { field.focus(); return 1 }
  if op == 0 {
    if focused, let editor=currentEditor() { savedSelection = (editor.string, editor.selectedRange) }
    field.blur()
    return 1
  }
  guard focused, let editor = window.firstResponder as? NSTextView, editor.isFieldEditor else { return 0 }
  if let value {
    editor.insertText(String(cString:value), replacementRange:NSRange(location:0,length:editor.string.utf16.count))
  } else {
    for kind: NSEvent.EventType in [.keyDown, .keyUp] {
      guard let event = NSEvent.keyEvent(with: kind, location: .zero, modifierFlags: [],
          timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
          context:nil, characters:"\r", charactersIgnoringModifiers:"\r", isARepeat:false,
          keyCode:36) else { return 0 }
      window.sendEvent(event)
    }
  }
  return 1
}
