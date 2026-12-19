// Every name this host uses that Apple does not promise to keep. Nothing else in the host may
// name one: each lookup below stops the process when its name is not in this list. When a new
// iOS runtime breaks the host, `Private.missing()` says which names that runtime no longer has.
//
// How a name is written:
//   -[Class selector:]      an instance method, +[Class selector:] a class method
//   Class.ivar              an instance variable
//   class Name              a class that is only looked up by name
//   symbol()                a C function or value that the runtime exports
//   Framework`_symbol       one it does not export, read from the framework's symbol table
// A reason that starts with "optional" marks a name that some runtimes or apps do not have.
//
// Outside this list, for the reasons the README gives under "Shims": two selectors in
// Controls.swift, and CAPackage and sourceLayer in Composite.swift, which runs on macOS.
import Foundation
import MachO
import ObjectiveC

typealias Pointer = UnsafeMutableRawPointer

enum Private {
  static let uses: KeyValuePairs<String, String> = [
    // Server.swift: the screen, which UIKit learns from SpringBoard and BackBoard on a phone.
    "-[UIScreen bounds]": "optional: screen size",
    "-[UIScreen _referenceBounds]": "optional: screen size",
    "-[UIScreen _unjailedReferenceBounds]": "optional: screen size",
    "-[UIScreen _mainSceneReferenceBounds]": "optional: screen size",
    "-[UIScreen _interfaceOrientedMainSceneBounds]": "screen size",
    "-[UIScreen _mainSceneFrame]": "screen size",
    "-[UIScreen _boundsForInterfaceOrientation:]": "the keyboard's width and height",
    "-[UIScreen _mainSceneBoundsForInterfaceOrientation:]": "the keyboard's width and height",
    "-[UIScreen _unjailedReferenceBoundsForInterfaceOrientation:]": "the keyboard's width and height",
    "-[UIScreen nativeBounds]": "screen size in pixels",
    "-[UIScreen _nativeDisplayBounds]": "screen size in pixels",
    "-[UIScreen _unjailedReferenceBoundsInPixels]": "screen size in pixels",
    "-[UIScreen _pointsPerInch]": "the keyboard's emoji and dictation buttons",
    "-[UIScreen _nativePointsPerMillimeter]": "the keyboard's emoji and dictation buttons",
    "-[UIScreen scale]": "three pixels a point",
    "-[UIScreen _scale]": "three pixels a point",
    "-[UIScreen nativeScale]": "three pixels a point",
    "-[UIScreen _nativeScale]": "three pixels a point",
    "-[UIScreen _setScale:]": "three pixels a point in the screen's traits",
    "-[UIScreen _updateTraits]": "three pixels a point in the screen's traits",
    "-[UIScreen gamut]": "P3 colours",
    "-[UIScreen _exclusionArea]": "the status bar's layout around the Dynamic Island",
    "-[UIScreen _displayCornerRadius]": "rounded corners of sheets and the screen",
    "-[UIScreen _displayCornerRadiusIgnoringZoom]": "rounded corners of sheets and the screen",
    "-[UIScreen _traitCollectionDisplayCornerRadius]": "rounded corners of sheets and the screen",
    "-[UIWindow _sceneSafeAreaInsetsIncludingStatusBar:]": "safe area under the status bar and over the home bar",
    "+[CAContext remoteContextWithOptions:]": "drawing stays in this process, off the Mac's WindowServer",
    "+[CAContext localContextWithOptions:]": "drawing stays in this process, off the Mac's WindowServer",
    "+[UIDictationController dictationIsFunctional]": "no wait for a dictation service",
    "-[UIDictationConnection dictationConnnectionDidChangeAvailability:]": "no wait for a dictation service",
    "-[UIKeyboardImpl _shouldMinimizeForHardwareKeyboard]": "the screen keyboard shows",
    "+[UIKeyboard shouldMinimizeForHardwareKeyboard]": "the screen keyboard shows",
    "-[_UIKeyboardFocusAssistant isFinalSceneInDeferringTargetChain]": "the field in focus reaches the keyboard",
    "-[_UIKeyboardFocusAssistant isAncestorOfDeferringTargetChain]": "the field in focus reaches the keyboard",
    "+[_UIRemoteKeyboards enabled]": "the keyboard is drawn in this process, at its full size",
    "-[UIPredictionViewController _lazilyCreateHostedView]": "focus on a field without a suggestions service",
    "+[AVCaptureDevice authorizationStatusForMediaType:]": "optional: the camera has not been asked for yet",
    "+[UIViewController _shouldDeferTransitions]": "sheets and alerts present without a server's reply",
    "+[UIPresentationController _shouldDeferTransitions]": "sheets and alerts present without a server's reply",
    "+[BKSHIDEventDeliveryManager sharedInstance]": "no connection to BackBoard",
    "UIApplicationInstantiateSingleton()": "the application object, without UIApplicationMain",
    "-[UIScene activationState]": "the app is in front",
    "-[UIApplication applicationState]": "the app is in front",
    "+[UIWindowScene _unassociatedWindowSceneForScreen:create:]": "a scene that no server made",
    "-[CAPortalLayer sourceLayer]": "glass and menus, which show another layer",
    "CAEncodeLayerTreeWithInfo()": "every picture: the layer tree as an archive",

    // Clock.swift: frames, which come from the display on a phone.
    "+[CADisplayLink displayLinkWithTarget:selector:]": "animations run at 60 Hz",
    "+[CADisplayLink displayLinkWithDisplay:target:selector:]": "animations run at 60 Hz",
    "-[UIScreen displayLinkWithTarget:selector:]": "animations run at 60 Hz",
    "-[UIScreen maximumFramesPerSecond]": "animations run at 60 Hz",
    "-[UIScreen displayConfiguration]": "the display's description",
    "+[CADisplay mainDisplay]": "the display's refresh rate",
    "class FBSDisplayConfiguration": "the display's description",
    "-[CADynamicFrameRateSource initWithDisplay:]": "UIKit's update cycle paces itself",
    "-[CADynamicFrameRateSource setPaused:]": "UIKit's update cycle paces itself",
    "-[CADynamicFrameRateSource isPaused]": "UIKit's update cycle paces itself",
    "-[CADynamicFrameRateSource setHighFrameRateReasons:count:]": "UIKit's update cycle paces itself",
    "-[CADynamicFrameRateSource setPreferredFrameRateRange:]": "UIKit's update cycle paces itself",
    "-[CADynamicFrameRateSource commitDeadline]": "UIKit's update cycle paces itself",
    "-[CADynamicFrameRateSource commitDeadlineAfterTimestamp:]": "UIKit's update cycle paces itself",

    // Events.swift: UIKit's touch pipeline, which UIApplicationMain starts on a phone.
    "BKSHIDEventRegisterEventCallbackOnQueue()": "no wait for BackBoard's touches",
    // A direct method: no selector reaches it, only its symbol.
    "UIKitCore`-[UIEventFetcher initWithWorkloopConfigurationBlock:]": "all touches",
    "-[UIEventFetcher _receiveHIDEvent:]": "all touches",
    "UIApplication._eventFetcher": "all touches",
    "-[UIApplication _run]": "UIKit's own start-up after launch",
    "UIKitCore`__UIUpdateSchedulerStart": "UIKit's update cycle, which redraws after a touch",
    "UIKitCore`__UIUpdateCycleMainScheduler": "UIKit's update cycle, which redraws after a touch",
    "GraphicsServices`___eventRunLoop": "scrolling, which runs the loop in a mode of its own",
    "GraphicsServices`___runLoopModeStack": "scrolling, which runs the loop in a mode of its own",
    "GraphicsServices`_GSEventPushRunLoopMode": "scrolling, which runs the loop in a mode of its own",

    // Touch.swift: a finger, and the list of controls.
    "IOHIDEventCreateDigitizerEvent()": "all touches",
    "IOHIDEventCreateDigitizerFingerEventWithQuality()": "all touches",
    "IOHIDEventSetIntegerValue()": "all touches",
    "IOHIDEventAppendEvent()": "all touches",
    "IOHIDEventSetSenderID()": "all touches",
    "BKSHIDEventSetDigitizerInfo()": "the window a touch goes to",
    "-[UIWindow _contextId]": "the window a touch goes to",
    "_AXSApplicationAccessibilityEnabled()": "the list of controls",
    "-[UIView _accessibilityUserTestingChildren]": "optional: SwiftUI's controls in the list",

    // StatusBar.swift: what SpringBoard draws over every app.
    "-[_UIStatusBar initWithStyle:]": "the status bar",
    "-[_UIStatusBar setStyle:]": "the status bar's light or dark content",
    "-[_UIStatusBar updateWithData:]": "the status bar's time, Wi-Fi and battery",
    "-[_UIStatusBarData setTimeEntry:]": "the status bar's time",
    "-[_UIStatusBarData setShortTimeEntry:]": "the status bar's time",
    "-[_UIStatusBarData setWifiEntry:]": "the status bar's Wi-Fi",
    "-[_UIStatusBarData setCellularEntry:]": "the status bar's carrier",
    "-[_UIStatusBarData setMainBatteryEntry:]": "the status bar's battery",
    "-[_UIStatusBarDataStringEntry setStringValue:]": "the status bar's time",
    "-[_UIStatusBarDataWifiEntry setStatus:]": "the status bar's Wi-Fi",
    "-[_UIStatusBarDataWifiEntry setDisplayValue:]": "the status bar's Wi-Fi",
    "-[_UIStatusBarDataCellularEntry setStatus:]": "the status bar's carrier",
    "-[_UIStatusBarDataBatteryEntry setCapacity:]": "the status bar's battery",
    "-[_UIStatusBarDataBatteryEntry setState:]": "the status bar's battery",
    "-[_UIStatusBarDataEntry setEnabled:]": "every status bar item",
    "-[UIViewController _effectiveStatusBarStyleViewController]": "the page's wish for the status bar",
    "-[UIViewController _effectiveHomeIndicatorAutoHiddenViewController]": "the page's wish for the home bar",
    "+[UIKeyboard activeKeyboard]": "no home bar over the keyboard",
    "-[UIWindow isInternalWindow]": "the bars' window stays out of the app's list",
    "-[UIWindow _canAffectStatusBarAppearance]": "the bars' window does not style itself",

    // App.swift: Swift's own entry point for an app, by its mangled name.
    "$s5UIKit17UIApplicationMainys5Int32VAD_SpySpys4Int8VGGSgSSSgAJtF()": "apps whose main is Swift's UIApplicationMain",
  ]

  private static let reasons = Dictionary(uniqueKeysWithValues: uses.map { ($0.key, $0.value) })

  private static func listed(_ name: String) {
    if reasons[name] == nil { fatalError("ios-layout: add \(name) to Private.swift") }
  }

  private static func parts(_ name: String) -> (owner: AnyClass?, selector: Selector, meta: Bool) {
    let inside = name.dropFirst(2).dropLast().split(separator: " ")
    let owner: AnyClass? = objc_getClass(String(inside[0])) as? AnyClass
    return (owner, sel_getUid(String(inside[1])), name.hasPrefix("+"))
  }

  static func selector(_ name: String) -> Selector {
    listed(name)
    return parts(name).selector
  }

  static func method(_ name: String) -> Method? {
    listed(name)
    let (owner, selector, meta) = parts(name)
    return meta ? class_getClassMethod(owner, selector) : class_getInstanceMethod(owner, selector)
  }

  static func type(_ name: String) -> AnyClass? {
    listed("class " + name)
    return objc_getClass(name) as? AnyClass
  }

  /// An exported C symbol, written `name()`.
  static func exported(_ name: String) -> UnsafeMutableRawPointer? {
    listed(name)
    return dlsym(UnsafeMutableRawPointer(bitPattern: -2), String(name.dropLast(2)))
  }

  /// A symbol that a framework keeps to itself, written Framework`_symbol.
  static func hidden(_ name: String) -> UnsafeMutableRawPointer? {
    listed(name)
    let words = name.split(separator: "`")
    let framework = "/\(words[0]).framework/"
    for index in 0..<_dyld_image_count() {
      guard let path = _dyld_get_image_name(index), strstr(path, framework) != nil,
        let image = _dyld_get_image_header(index)
      else { continue }
      return symbol(String(words[1]), in: image, slide: _dyld_get_image_vmaddr_slide(index))
    }
    return nil
  }

  private static func symbol(_ name: String, in image: UnsafePointer<mach_header>, slide: Int)
    -> UnsafeMutableRawPointer?
  {
    var table: UnsafePointer<symtab_command>?
    var link: UnsafePointer<segment_command_64>?
    var command = UnsafeRawPointer(image) + MemoryLayout<mach_header_64>.size
    for _ in 0..<image.pointee.ncmds {
      let load = command.assumingMemoryBound(to: load_command.self)
      if load.pointee.cmd == UInt32(LC_SYMTAB) {
        table = command.assumingMemoryBound(to: symtab_command.self)
      }
      if load.pointee.cmd == UInt32(LC_SEGMENT_64) {
        let segment = command.assumingMemoryBound(to: segment_command_64.self)
        let found = withUnsafeBytes(of: segment.pointee.segname) {
          strcmp($0.baseAddress!.assumingMemoryBound(to: CChar.self), SEG_LINKEDIT) == 0
        }
        if found { link = segment }
      }
      command += Int(load.pointee.cmdsize)
    }
    guard let table, let link else { return nil }
    let base = UnsafeRawPointer(bitPattern: Int(link.pointee.vmaddr) + slide - Int(link.pointee.fileoff))!
    let symbols = (base + Int(table.pointee.symoff)).assumingMemoryBound(to: nlist_64.self)
    let strings = (base + Int(table.pointee.stroff)).assumingMemoryBound(to: CChar.self)
    for index in 0..<Int(table.pointee.nsyms) where symbols[index].n_value != 0 {
      if strcmp(strings + Int(symbols[index].n_un.n_strx), name) == 0 {
        return UnsafeMutableRawPointer(bitPattern: Int(symbols[index].n_value) + slide)
      }
    }
    return nil
  }

  private static func found(_ name: String) -> Bool {
    if name.hasPrefix("class ") { return objc_getClass(String(name.dropFirst(6))) != nil }
    if name.hasSuffix("()") { return exported(name) != nil }
    if name.contains("`") { return hidden(name) != nil }
    if name.hasPrefix("-[") || name.hasPrefix("+[") { return method(name) != nil }
    let words = name.split(separator: ".")
    return class_getInstanceVariable(objc_getClass(String(words[0])) as? AnyClass, String(words[1])) != nil
  }

  /// The names this runtime lacks, each with what stops working. Optional ones are left out.
  static func missing() -> [String] {
    uses.filter { !$0.value.hasPrefix("optional") && !found($0.key) }.map { "\($0.key): \($0.value)" }
  }

  /// Says on the error stream what a new runtime took away. PHONE_CHECK=1 stops there.
  static func check() {
    let gone = missing()
    for line in gone { fputs("ios-layout: this iOS runtime has no \(line)\n", stderr) }
    guard getenv("PHONE_CHECK") != nil else { return }
    let version = ProcessInfo.processInfo.operatingSystemVersionString
    let report: [String: Any] = ["runtime": version, "names": uses.count, "missing": gone]
    let data = try! JSONSerialization.data(withJSONObject: report)
    print(String(decoding: data, as: UTF8.self))
    exit(gone.isEmpty ? 0 : 1)
  }
}

/// Replaces a method with a block. The block takes the receiver, then the method's arguments.
func replace<Block>(_ name: String, _ block: Block) {
  guard let method = Private.method(name) else { return }
  method_setImplementation(method, imp_implementationWithBlock(unsafeBitCast(block, to: AnyObject.self)))
}

private let message = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "objc_msgSend")!

/// Sends a private message: `let (call, name) = send("-[A b:]", (@convention(c) ...).self)`.
func send<Function>(_ name: String, _ type: Function.Type) -> (Function, Selector) {
  (unsafeBitCast(message, to: type), Private.selector(name))
}

/// An exported private C function, as a function of the given type.
func function<Function>(_ name: String, _ type: Function.Type) -> Function {
  guard let found = Private.exported(name) else { fatalError("ios-layout: no \(name)") }
  return unsafeBitCast(found, to: type)
}

/// Adds a method that answers nothing: zero, nil or an empty rectangle, by the type `like` gives it.
func addEmptyMethod(_ owner: AnyClass, _ name: Selector, like: AnyClass?) -> Bool {
  guard let method = class_getInstanceMethod(like, name), let types = method_getTypeEncoding(method)
  else { return false }
  let returned = String(cString: method_copyReturnType(method)).drop { "rnNoORV".contains($0) }
  let block: AnyObject
  if "vcislqCISLQB@#:*^".contains(returned.first ?? "v") {
    block = unsafeBitCast({ _ in 0 } as @convention(block) (AnyObject) -> Int, to: AnyObject.self)
  } else if returned.first == "d" || returned.first == "f" || returned.hasPrefix("{CG")
    || returned.hasPrefix("{UIEdgeInsets")
  {
    // Up to four floating-point numbers come back in the same registers.
    block = unsafeBitCast({ _ in .zero } as @convention(block) (AnyObject) -> CGRect, to: AnyObject.self)
  } else {
    fputs("ios-layout: cannot answer \(name) with \(returned)\n", stderr)
    return false
  }
  return class_addMethod(owner, name, imp_implementationWithBlock(block), types)
}
