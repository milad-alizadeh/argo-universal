// The status bar, Dynamic Island and home bar. On a phone SpringBoard puts them over the app.
// Here UIKit's own views for them go in a window that takes no touches.
import UIKit

private let wifiConnected = 5, noCellular = 1, batteryState = 0
// What the bar view takes.
private let lightContent = 1, darkContent = 3

final class PhoneBars: UIWindow {
  @objc(isInternalWindow) func isInternalWindow() -> Bool { true }
  override var canBecomeKey: Bool { false }
  @objc(_canAffectStatusBarAppearance) func canAffectStatusBarAppearance() -> Bool { false }
  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? { nil }
}

private var window: PhoneBars?
private var bar: UIView?
private var pill: UIView?
private var pillUntil = 0.0

/// iOS 27 shows the home bar for a moment when an app opens or the bottom edge is touched, and
/// hides it otherwise.
func phoneBarTouched(_ point: CGPoint) {
  if point.y > Device.screen.height - Device.safe.bottom { pillUntil = CACurrentMediaTime() + 1 }
}

/// Sets a private property by the setter that Private.swift lists.
private func set(_ object: AnyObject, _ setter: String, _ value: Any) {
  let name = NSStringFromSelector(Private.selector(setter)).dropFirst(3).dropLast()
  object.setValue(value, forKey: name.prefix(1).lowercased() + name.dropFirst())
}

private func entry(_ kind: String) -> AnyObject {
  let made = (objc_getClass("_UIStatusBarData\(kind)Entry") as! NSObject.Type).init()
  set(made, "-[_UIStatusBarDataEntry setEnabled:]", true)
  return made
}

// What the Simulator shows: the Mac's time, full Wi-Fi, no carrier and a full battery.
private func data() -> AnyObject {
  let clock = DateFormatter()
  clock.dateFormat = DateFormatter.dateFormat(fromTemplate: "jmm", options: 0, locale: clock.locale)
  clock.amSymbol = ""
  clock.pmSymbol = ""
  let time = entry("String"), wifi = entry("Wifi"), phone = entry("Cellular"), battery = entry("Battery")
  let all = (objc_getClass("_UIStatusBarData") as! NSObject.Type).init()
  let now = clock.string(from: Date()).trimmingCharacters(in: .whitespaces)
  set(time, "-[_UIStatusBarDataStringEntry setStringValue:]", now)
  set(wifi, "-[_UIStatusBarDataWifiEntry setStatus:]", wifiConnected)
  set(wifi, "-[_UIStatusBarDataWifiEntry setDisplayValue:]", 3)
  set(phone, "-[_UIStatusBarDataCellularEntry setStatus:]", noCellular)
  set(battery, "-[_UIStatusBarDataBatteryEntry setCapacity:]", 100)
  set(battery, "-[_UIStatusBarDataBatteryEntry setState:]", batteryState)
  set(all, "-[_UIStatusBarData setTimeEntry:]", time)
  set(all, "-[_UIStatusBarData setShortTimeEntry:]", time)
  set(all, "-[_UIStatusBarData setWifiEntry:]", wifi)
  set(all, "-[_UIStatusBarData setCellularEntry:]", phone)
  set(all, "-[_UIStatusBarData setMainBatteryEntry:]", battery)
  return all
}

private func build(_ scene: UIWindowScene) -> PhoneBars {
  let made = PhoneBars(windowScene: scene)
  made.isUserInteractionEnabled = false
  made.windowLevel = UIWindow.Level(1e6)
  made.rootViewController = UIViewController()
  let page = made.rootViewController!.view!
  let camera = UIView(frame: Device.island)
  camera.backgroundColor = .black
  camera.layer.cornerRadius = Device.island.height / 2
  camera.layer.cornerCurve = .continuous
  // The initialiser takes over the reference that alloc returns, so both go by plain pointers.
  typealias Alloc = @convention(c) (AnyClass, Selector) -> Pointer
  typealias Make = @convention(c) (Pointer, Selector, Int) -> Pointer
  let (make, name) = send("-[_UIStatusBar initWithStyle:]", Make.self)
  let blank = unsafeBitCast(make, to: Alloc.self)(objc_getClass("_UIStatusBar") as! AnyClass, sel_getUid("alloc"))
  let status = Unmanaged<UIView>.fromOpaque(make(blank, name, 0)).takeRetainedValue()
  status.frame = CGRect(x: 0, y: 0, width: Device.screen.width, height: Device.safe.top)
  page.addSubview(camera)
  page.addSubview(status)
  // MaterialKit's home bar is a backdrop filter that the Mac's renderer does not draw, so this
  // one is a plain bar in the grey the Simulator shows over a light or a dark page.
  let home = UIView(frame: Device.homeBar)
  home.layer.cornerRadius = Device.homeBar.height / 2
  page.addSubview(home)
  made.isHidden = false
  bar = status
  pill = home
  return made
}

/// The bars' window, brought up to date for each picture: the time, and the style that the
/// app's page asks for.
func phoneBars(_ scene: UIWindowScene) -> UIWindow {
  let bars = window ?? build(scene)
  window = bars
  guard let bar, let pill else { return bars }
  // No server resolves the page's wish here, so ask the page that owns the bar.
  typealias Ask = @convention(c) (AnyObject, Selector) -> UIViewController?
  let front = scene.keyWindow
  let root = front?.rootViewController
  let (ask, style) = send("-[UIViewController _effectiveStatusBarStyleViewController]", Ask.self)
  let owner = root.flatMap { ask($0, style) }
  let dark = front?.traitCollection.userInterfaceStyle == .dark
  let wish = owner?.preferredStatusBarStyle ?? .default
  let light = wish == .default ? dark : wish == .lightContent
  let (setStyle, styleName) = send("-[_UIStatusBar setStyle:]", (@convention(c) (AnyObject, Selector, Int) -> Void).self)
  setStyle(bar, styleName, light ? lightContent : darkContent)
  let (update, updateName) = send(
    "-[_UIStatusBar updateWithData:]", (@convention(c) (AnyObject, Selector, AnyObject) -> Void).self)
  update(bar, updateName, data())
  bar.isHidden = owner?.prefersStatusBarHidden ?? false
  let (_, home) = send("-[UIViewController _effectiveHomeIndicatorAutoHiddenViewController]", Ask.self)
  let asked = root.flatMap { ask($0, home) } ?? root
  // The keyboard covers the home bar's place, and iOS shows none over it.
  typealias Keys = @convention(c) (AnyClass, Selector) -> UIView?
  let (keys, active) = send("+[UIKeyboard activeKeyboard]", Keys.self)
  let typing = keys(objc_getClass("UIKeyboard") as! AnyClass, active)?.window != nil
  let resting = CACurrentMediaTime() > pillUntil
  pill.isHidden = resting || typing || (asked?.prefersHomeIndicatorAutoHidden ?? false)
  pill.backgroundColor = UIColor(white: dark ? 0.18 : 0.38, alpha: 1)
  bars.layoutIfNeeded()
  CATransaction.flush()
  return bars
}
