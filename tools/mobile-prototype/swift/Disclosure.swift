import SwiftUI

// The Expo Button requests Children() from the module. Carry the mounted
// content through the environment so each live button owns its own slot.
private struct ChildSlot: EnvironmentKey {
  static let defaultValue: AnyView? = nil
}
private extension EnvironmentValues {
  var slotContent: AnyView? {
    get { self[ChildSlot.self] }
    set { self[ChildSlot.self] = newValue }
  }
}
struct Children: View {
  @Environment(\.slotContent) var content
  var body: some View { content! }
}
extension PickerSlots { var isEmpty: Bool { options.isEmpty } }

private struct Row: Decodable {
  let title: String
  let value: String?
  let symbol: String?
  let disclosure: String
  let accessibilityLabel: String?
}
private var buttons: [ControlHost] = []
private var pressed: Int32 = -1
@_cdecl("expo_pressed")
public func takePress() -> Int32 {
  defer { pressed = -1 }
  return pressed
}
@_cdecl("expo_remove_buttons")
public func removeButtons() {
  for button in buttons { button.removeFromSuperview() }
  buttons.removeAll()
}
@_cdecl("expo_disclosure")
public func disclosure(_ pointer: UnsafeRawPointer, _ json: UnsafePointer<CChar>, _ y: Double,
                       _ action: Int32) -> Int32 {
  guard let row = try? JSONDecoder().decode(Row.self, from: Data(String(cString: json).utf8)) else { return 0 }
  let root = Unmanaged<NSView>.fromOpaque(pointer).takeUnretainedValue()
  let props = ButtonProps()
  props.onButtonPress.press = { pressed = action }
  let slot = HStack {
    if let symbol = row.symbol, let icon = NSImage(systemSymbolName: symbol, accessibilityDescription: nil) {
      Image(nsImage: icon)
    }
    Text(row.title)
    Spacer()
    if let value = row.value { Text(value).foregroundStyle(.secondary) }
    Image(systemName: row.disclosure).foregroundStyle(.tertiary)
  }.lineLimit(1).contentShape(Rectangle())
  let body = Button(props: props).environment(\.slotContent, AnyView(slot))
    .buttonStyle(.plain).disabled(action < 0).environment(\.colorScheme, hostScheme)
  let host = ControlHost(rootView: AnyView(body))
  host.frame = CGRect(x: 32, y: y, width: 328, height: 51)
  root.addSubview(host)
  host.layoutSubtreeIfNeeded()
  host.expose(.button, row.accessibilityLabel ?? row.title, row.value, enabled: action >= 0)
  buttons.append(host)
  return 1
}
@_cdecl("expo_button_at")
public func buttonAt(_ x: Double, _ y: Double) -> Int32 {
  buttons.contains { $0.frame.contains(CGPoint(x: x, y: y)) } ? 1 : 0
}

// These accessibility properties belong to the host. The SwiftUI content
// remains the installed Expo control. The host does not invoke JS directly.
final class ControlHost: NSHostingView<AnyView> {
  private var info: (role: NSAccessibility.Role, name: String, value: Any?, enabled: Bool)?
  func expose(_ role: NSAccessibility.Role, _ name: String, _ value: Any?, enabled: Bool) {
    info = (role, name, value, enabled)
  }

  override func isAccessibilityElement() -> Bool { info != nil }
  override func accessibilityRole() -> NSAccessibility.Role? { info?.role }
  override func accessibilityLabel() -> String? { info?.name }
  override func accessibilityValue() -> Any? { info?.value }
  override func isAccessibilityEnabled() -> Bool { info?.enabled ?? false }

  override func accessibilityPerformPress() -> Bool {
    guard let window, !isHidden, isAccessibilityEnabled() else { return false }
    let x: CGFloat
    switch accessibilityRole() {
    case .button: x = bounds.midX
    case .checkBox: x = bounds.midX + fittingSize.width * 0.5 - 20
    default: return false
    }
    let point = convert(NSPoint(x: x, y: bounds.midY), to: nil)
    let pair = [NSEvent.EventType.leftMouseDown, .leftMouseUp].compactMap { type in
      NSEvent.mouseEvent(with: type, location: point, modifierFlags: [],
        timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
        context: nil, eventNumber: 1, clickCount: 1, pressure: type == .leftMouseDown ? 1 : 0)
    }
    guard pair.count == 2 else { return false }
    for event in pair { NSApp.postEvent(event, atStart: false) }
    return true
  }
}
