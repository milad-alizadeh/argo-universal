import ExpoModulesCore
import SwiftUI

// Only the labelled, controlled, enabled toggle contract.
open class UIBaseViewProps: ObservableObject { var children: PickerSlots? }
enum ExpoSwiftUI { typealias View = SwiftUI.View }
final class EventDispatcher { var press: (() -> Void)?; func callAsFunction() { press!() }
  var select: ((String) -> Void)?
  func callAsFunction(_ data: [String: Any]) { if let text = data["value"] as? String { change!(text) }
    else if let start = data["start"] as? Int { selectRange!(start, data["end"] as! Int) }
    else { select!(data["selection"] as! String) } }
  var change: ((String)->Void)?
  var focus: ((Bool)->Void)?
  var selectRange: ((Int,Int)->Void)?
  var emit: ((Bool) -> Void)?
  func callAsFunction(_ data: [String: Bool]) { if let flag=data["value"] { focus!(flag) } else { emit!(data["isOn"]!) } }
}
private var toggle: ControlHost?
@_cdecl("expo_toggle")
public func mountToggle(
  _ pointer: UnsafeRawPointer, _ label: UnsafePointer<CChar>, _ y: Double, _ value: Int32,
  _ disabled: Int32, _ changed: @escaping @convention(c) (Int32) -> Void
) {
  let root = Unmanaged<NSView>.fromOpaque(pointer).takeUnretainedValue()
  let props = ToggleProps()
  props.label = String(cString: label)
  props.isOn = value == 1
  props.onIsOnChange.emit = { changed($0 ? 1 : 0) }
  let body = ToggleView(props: props).disabled(disabled == 1).toggleStyle(.switch).foregroundStyle(
    hostScheme == .dark ? Color.white : Color.black
  ).environment(\.colorScheme, hostScheme)
    .transaction { transaction in
      if ProcessInfo.processInfo.environment["PROBE_SURFACE"] == "1" {
        transaction.disablesAnimations = true
        transaction.animation = nil
      }
    }
  let host: ControlHost
  if let toggle {
    host = toggle
    host.rootView = AnyView(body)
  } else {
    host = ControlHost(rootView: AnyView(body))
    root.addSubview(host)
  }
  host.frame = CGRect(x: 32, y: y, width: 328, height: 52)
  host.layoutSubtreeIfNeeded()
  host.expose(.checkBox, String(cString: label), NSNumber(value: value == 1), enabled: disabled == 0)
  toggle = host
}
@_cdecl("toggle_handle")
public func toggleHandle() -> UnsafeRawPointer? {
  guard let toggle else { return nil }
  return UnsafeRawPointer(Unmanaged.passUnretained(toggle).toOpaque())
}

@_cdecl("unmount_toggle")
public func unmountToggle() {
  toggle?.removeFromSuperview()
  toggle = nil
}
