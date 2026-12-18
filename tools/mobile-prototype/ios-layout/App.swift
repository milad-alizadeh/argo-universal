// Runs an unmodified iOS app without a simulator device. Inserted into the app's own process,
// it takes the place of UIApplicationMain, which would wait for SpringBoard.
import CloudKit
import UIKit
import UserNotifications

private var scene: UIWindowScene!
private var app: UIApplicationDelegate?
private var page: UIWindowSceneDelegate?

/// iOS makes these itself, so their classes offer Swift no initialiser.
private func create<Made: NSObject>(_ type: Made.Type) -> Made {
  (type as AnyObject).perform(sel_getUid("new")).takeRetainedValue() as! Made
}

/// What iOS hands the app when a link opens it.
final class PhoneOptions: UIScene.OpenURLOptions {
  override var sourceApplication: String? { nil }
  override var annotation: Any? { nil }
  override var openInPlace: Bool { false }
  override var eventAttribution: UIEventAttribution? { nil }
}

final class PhoneLink: UIOpenURLContext {
  var address: URL?
  override var url: URL { address! }
  override var options: UIScene.OpenURLOptions { create(PhoneOptions.self) }
}

private func links(_ address: String) -> Set<UIOpenURLContext> {
  let link = create(PhoneLink.self)
  link.address = URL(string: address)
  return [link]
}

/// What the scene opens with. PHONE_LINK opens the app on a link.
final class PhoneLaunch: UIScene.ConnectionOptions {
  override var urlContexts: Set<UIOpenURLContext> {
    ProcessInfo.processInfo.environment["PHONE_LINK"].map(links) ?? []
  }
  override var userActivities: Set<NSUserActivity> { [] }
  override var sourceApplication: String? { nil }
  override var handoffUserActivityType: String? { nil }
  override var shortcutItem: UIApplicationShortcutItem? { nil }
  override var notificationResponse: UNNotificationResponse? { nil }
  override var cloudKitShareMetadata: CKShare.Metadata? { nil }
}

private func tell(_ name: Notification.Name, _ object: Any) {
  NotificationCenter.default.post(name: name, object: object)
}

/// The app's visible windows, back to front.
func phoneWindows() -> [UIWindow] {
  scene.windows.filter { !$0.isHidden }.sorted { $0.windowLevel.rawValue < $1.windowLevel.rawValue }
}

// Each view with its frame and the safe area it sees.
private func listViews(_ view: UIView, _ depth: Int, _ lines: inout [String]) {
  let safe = view.safeAreaInsets, indent = String(repeating: " ", count: depth)
  lines.append("\(indent)\(type(of: view)) \(NSCoder.string(for: view.frame)) safe \(safe.top) \(safe.bottom)")
  for child in view.subviews { listViews(child, depth + 1, &lines) }
}

private func reply(_ value: [String: Any]) {
  var data = try! JSONSerialization.data(withJSONObject: value)
  data.append(10)
  FileHandle.standardOutput.write(data)
}

// An animation without an end is not motion: a blinking text cursor repeats for ever, and glass
// binds itself to the layer it follows with one of endless length.
private func ends(_ layer: CALayer) -> Bool {
  (layer.animationKeys() ?? []).contains { key in
    guard let animation = layer.animation(forKey: key) else { return false }
    return animation.repeatCount <= 1e6 && animation.repeatDuration <= 1e6 && animation.duration <= 1e6
  }
}

private func moving(_ layer: CALayer) -> Int {
  (layer.sublayers ?? []).reduce(ends(layer) ? 1 : 0) { $0 + moving($1) }
}

// One archive for each visible window, back to front, and how many layers are still animating.
private func writeLayers(_ prefix: String) {
  let windows = phoneWindows() + [phoneBars(scene)]
  CATransaction.flush()
  var files: [String] = []
  var animating = 0
  for window in windows {
    animating += moving(window.layer)
    let file = "\(prefix).\(files.count).caar"
    try? phoneLayers(window.layer)?.write(to: URL(fileURLWithPath: file), options: .atomic)
    files.append(file)
  }
  reply(["layers": files, "moving": animating])
}

private func point(_ value: Any?) -> CGPoint? {
  guard let pair = value as? [Double], pair.count == 2 else { return nil }
  return CGPoint(x: pair[0], y: pair[1])
}

// One JSON object for each order and each answer. protocol.mts in the folder above names them.
private func obey(_ line: String) {
  guard let order = try? JSONSerialization.jsonObject(with: Data(line.utf8)) as? [String: Any] else {
    return reply(["error": "not an order"])
  }
  if let prefix = order["layers"] as? String {
    writeLayers(prefix)
  } else if let from = point(order["from"]) {
    let seconds = order["seconds"] as? Double ?? 0.06
    phoneDrag(from: from, to: point(order["to"]) ?? from, seconds: seconds) { reply(["ok": true]) }
  } else if let text = order["type"] as? String {
    reply(["ok": phoneType(text)])
  } else if let label = order["activate"] as? String {
    reply(["ok": phoneActivate(label)])
  } else if order["controls"] != nil {
    reply(["controls": phoneControls()])
  } else if order["views"] != nil {
    var lines: [String] = []
    for window in phoneWindows() { listViews(window, 0, &lines) }
    reply(["views": lines])
  } else if let address = order["open"] as? String {
    page?.scene?(scene, openURLContexts: links(address))
    reply(["ok": true])
  } else {
    reply(["error": "unknown order"])
  }
}

private func listen() {
  Thread.detachNewThread {
    while let line = readLine() { DispatchQueue.main.async { obey(line) } }
    exit(0)
  }
}

private func connectScene(_ application: UIApplication) {
  let manifest = Bundle.main.infoDictionary?["UIApplicationSceneManifest"] as? [String: Any]
  let configurations = manifest?["UISceneConfigurations"] as? [String: Any]
  let roles = configurations?["UIWindowSceneSessionRoleApplication"] as? [[String: Any]]
  let name = roles?.first?["UISceneDelegateClassName"] as? String ?? ""
  let owner = NSClassFromString(name) ?? NSClassFromString((name as NSString).pathExtension)
  page = (owner as? NSObject.Type)?.init() as? UIWindowSceneDelegate
  scene.delegate = page
  page?.scene?(scene, willConnectTo: scene.session, options: create(PhoneLaunch.self))
  tell(UIScene.willConnectNotification, scene!)
  page?.sceneWillEnterForeground?(scene)
  tell(UIApplication.willEnterForegroundNotification, application)
  page?.sceneDidBecomeActive?(scene)
  tell(UIScene.didActivateNotification, scene!)
  tell(UIApplication.didBecomeActiveNotification, application)
}

// The app's own delegate: the class in its own image (or Xcode debug dylib) that declares itself one.
private func delegateType() -> NSObject.Type? {
  guard let path = Bundle.main.executablePath else { return nil }
  let raw = Bundle.main.infoDictionary?["CFBundleExecutable"] as? String ?? ""
  let prefixes = [raw + ".", raw.replacingOccurrences(of: "-", with: "_") + "."]
  for image in [path, path + ".debug.dylib"] {
    var count: UInt32 = 0
    guard let names = objc_copyClassNamesForImage(image, &count), count > 0 else { continue }
    defer { free(names) }
    var fallback: NSObject.Type?
    for index in 0..<Int(count) {
      guard let owner = objc_getClass(names[index]) as? AnyClass else { continue }
      let className = NSStringFromClass(owner)
      let inModule = prefixes.contains { className.hasPrefix($0) } || className == "AppDelegate"
      var parent: AnyClass? = owner
      while let found = parent {
        if class_conformsToProtocol(found, UIApplicationDelegate.self) {
          if inModule { return owner as? NSObject.Type }
          if fallback == nil { fallback = owner as? NSObject.Type }
          break
        }
        parent = class_getSuperclass(found)
      }
    }
    if let fallback { return fallback }
  }
  return nil
}

private func runApp(_ delegate: NSObject.Type?) -> Never {
  autoreleasepool {
    scene = phoneScene()
    phoneEvents()
    let application = UIApplication.shared
    app = delegate?.init() as? UIApplicationDelegate
    application.delegate = app
    _ = app?.application?(application, willFinishLaunchingWithOptions: nil)
    _ = app?.application?(application, didFinishLaunchingWithOptions: nil)
    tell(UIApplication.didFinishLaunchingNotification, application)
    phoneLaunched = true
    phoneAccessibility()
    connectScene(application)
    listen()
    reply(["ready": true])
  }
  // This readies UIKit, then returns because no SpringBoard answers. Detach the delegate around
  // `_run` so UIKit does not invoke `didFinishLaunchingWithOptions:` a second time.
  UIApplication.shared.delegate = nil
  let (run, name) = send("-[UIApplication _run]", (@convention(c) (AnyObject, Selector) -> Void).self)
  run(UIApplication.shared, name)
  UIApplication.shared.delegate = app
  phoneRun()
}

// dyld reads these pairs when it loads the library: ours, then the one it stands in for.
typealias Words = UnsafeMutablePointer<UnsafeMutablePointer<CChar>?>?
typealias Main = @convention(c) (Int32, Words, Pointer?, Pointer?) -> Int32
// Swift passes each optional string as two words.
typealias SwiftMain = @convention(c) (Int32, Words, Int, Int, Int, Int) -> Int32

@_extern(c, "UIApplicationMain")
func applicationMain(_ count: Int32, _ words: Words, _ principal: Pointer?, _ delegate: Pointer?) -> Int32
@_extern(c, "$s5UIKit17UIApplicationMainys5Int32VAD_SpySpys4Int8VGGSgSSSgAJtF")
func swiftApplicationMain(_ count: Int32, _ words: Words, _ a: Int, _ b: Int, _ c: Int, _ d: Int) -> Int32

@_cdecl("phone_main")
func phoneMain(_ count: Int32, _ words: Words, _ principal: Pointer?, _ delegate: Pointer?) -> Int32 {
  let name = delegate.map { Unmanaged<NSString>.fromOpaque($0).takeUnretainedValue() as String }
  runApp(name.flatMap { NSClassFromString($0) as? NSObject.Type } ?? delegateType())
}

// The names Swift passes are looked up instead of decoded.
@_cdecl("phone_swift_main")
func phoneSwiftMain(_ count: Int32, _ words: Words, _ a: Int, _ b: Int, _ c: Int, _ d: Int) -> Int32 {
  runApp(delegateType())
}

@section("__DATA,__interpose") @used
let mainTaken: (Main, Main) = (phoneMain, applicationMain)
@section("__DATA,__interpose") @used
let swiftMainTaken: (SwiftMain, SwiftMain) = (phoneSwiftMain, swiftApplicationMain)
