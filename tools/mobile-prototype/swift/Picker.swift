import ExpoModulesCore
import SwiftUI

private(set) var hostScheme: ColorScheme = .light
@_cdecl("expo_scheme")
public func setHostScheme(_ dark: Int32) {
  hostScheme = dark == 1 ? .dark : .light
}

// The supported Expo slot holds one text label and string-tagged choices.
struct Either<A: Equatable, B: Equatable>: Equatable {
  let first: A
  func get<T>() -> T? { first as? T }
}
struct Choice: Decodable {
  let tag: String
  let label: String
}
struct PickerSlots: Decodable {
  let title: String
  let options: [Choice]
  func slot(_ name: String) -> AnyView? {
    if name == "label" { return AnyView(Text(title)) }
    guard name == "content" else { return nil }
    return AnyView(ForEach(options, id: \.tag) { option in
      Text(option.label).tag(Optional<AnyHashable>.some(AnyHashable(option.tag)))
    })
  }
}

private var pickerHost: ControlHost?
private var pickerProps: PickerProps?
private var picked: String?
@_cdecl("expo_picker")
public func mountPicker(_ pointer: UnsafeRawPointer, _ json: UnsafePointer<CChar>,
  _ selection: UnsafePointer<CChar>, _ y: Double, _ enabled: Int32) -> Int32 {
  let surface = Unmanaged<NSView>.fromOpaque(pointer).takeUnretainedValue()
  let bytes = Data(String(cString: json).utf8)
  guard let slots = try? JSONDecoder().decode(PickerSlots.self, from: bytes),
    slots.options.contains(where: { $0.tag == String(cString: selection) }) else { return 0 }
  // A new controlled value can arrive before the menu's previous SwiftUI
  // state has finished updating. Remount only when the model changes.
  if let old = pickerProps?.selection?.first, old != String(cString: selection) {
    unmountPicker()
  }
  let props = pickerProps ?? PickerProps()
  props.children = slots
  props.selection = Either(first: String(cString: selection))
  props.onSelectionChange.select = { picked = $0 }
  let body = AnyView(PickerView(props: props).pickerStyle(.menu).disabled(enabled == 0)
    .environment(\.colorScheme, hostScheme))
  let host: ControlHost
  if let mounted = pickerHost {
    host = mounted
    host.rootView = body
  } else {
    host = ControlHost(rootView: body)
    surface.addSubview(host)
  }
  host.frame = CGRect(x: 32, y: y, width: 328, height: 52)
  host.layoutSubtreeIfNeeded()
  host.expose(.popUpButton, slots.title, slots.options.first { $0.tag == props.selection?.first }?.label, enabled: enabled != 0)
  pickerHost = host
  pickerProps = props
  return 1
}

private var tracking: NSObjectProtocol?
@_cdecl("expo_choose")
public func choosePicker(_ index: Int32) -> Int32 {
  guard let host = pickerHost, let options = pickerProps?.children?.options,
    options.indices.contains(Int(index)), let window = host.window, tracking == nil else { return 0 }
  let target=options[Int(index)].label
  let center=NSPoint(x:host.bounds.midX+60,y:host.bounds.midY)
  let location=host.convert(center,to:nil)
  let nc=NotificationCenter.default
  tracking=nc.addObserver(forName:NSMenu.didBeginTrackingNotification,object:nil,queue:.main) { note in
    guard let menu=note.object as? NSMenu else {return}
    fputs("source picker menu \(menu.items.map { $0.title })\n",stderr)
    RunLoop.main.perform(inModes:[.eventTracking,.default]) {
      if let observation=tracking {nc.removeObserver(observation); tracking=nil}
      let matches=menu.items.filter { $0.title==target && $0.isEnabled }
      menu.cancelTracking()
      guard matches.count==1, Set(menu.items.map { $0.title }).isSuperset(of:options.map { $0.label }) else {return}
      menu.performActionForItem(at:menu.index(of:matches[0]))
    }
  }
  for type in [NSEvent.EventType.leftMouseDown,.leftMouseUp] {
    guard let event=NSEvent.mouseEvent(with:type,location:location,modifierFlags:[],timestamp:ProcessInfo.processInfo.systemUptime,windowNumber:window.windowNumber,context:nil,eventNumber:1,clickCount:1,pressure:type == .leftMouseDown ? 1 : 0) else {return -1}
    NSApp.postEvent(event,atStart:false)
  }
  return 1
}

@_cdecl("expo_choice")
public func takePickerChange() -> Int32 {
  guard let value = picked else { return -1 }
  picked = nil
  guard let index = pickerProps?.children?.options.firstIndex(where: { $0.tag == value }) else {
    return -2
  }
  return Int32(index)
}


@_cdecl("unmount_picker")
public func unmountPicker() {
  pickerHost?.removeFromSuperview()
  pickerHost = nil
  pickerProps = nil
  picked = nil
}
