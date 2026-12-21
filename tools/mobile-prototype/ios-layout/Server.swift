// Readies UIKit in a process that no simulator device owns. Each function here gives an answer
// that SpringBoard, BackBoard or another service gives on a phone.
import UIKit

/// The phone this host is. Another phone is another set of these numbers; the Simulator's
/// device type holds the size and scale, and a picture from a leased Simulator the rest.
enum Device {
  // iPhone 18 Pro, in points. The notch and home bar areas are that phone's own.
  static let screen = CGRect(x: 0, y: 0, width: 402, height: 874)
  static let scale: CGFloat = 3
  static let pixels = CGRect(x: 0, y: 0, width: screen.width * scale, height: screen.height * scale)
  static let safe = UIEdgeInsets(top: 62, left: 0, bottom: 34, right: 0)
  static let corner: CGFloat = 62
  static let pixelsPerInch: CGFloat = 460
  static let island = CGRect(x: 153.67, y: 14, width: 94.67, height: 36.67)
  static let homeBar = CGRect(x: 129, y: 861, width: 144, height: 5)
  static let frame = 1.0 / 60
}

typealias Rect = @convention(block) (AnyObject) -> CGRect
typealias Number = @convention(block) (AnyObject) -> CGFloat
typealias Whole = @convention(block) (AnyObject) -> Int
typealias Flag = @convention(block) (AnyObject) -> Bool
typealias Object = @convention(block) (AnyObject) -> AnyObject?

/// Stands in for a server connection that does not exist here: answers every message with itself.
final class Absent: NSObject {
  override class func resolveInstanceMethod(_ name: Selector!) -> Bool {
    let me: @convention(block) (AnyObject) -> AnyObject = { $0 }
    return class_addMethod(self, name, imp_implementationWithBlock(unsafeBitCast(me, to: AnyObject.self)), "@@:")
  }
}

/// The Dynamic Island's place, which the status bar lays itself out around.
final class PhoneIsland: NSObject {
  @objc func rect() -> CGRect { Device.island }
}

private let absent = Absent()
private let island = PhoneIsland()

private func screenSize() {
  let whole: Rect = { _ in Device.screen }
  for name in ["bounds", "_referenceBounds", "_unjailedReferenceBounds", "_mainSceneReferenceBounds",
    "_interfaceOrientedMainSceneBounds", "_mainSceneFrame"]
  { replace("-[UIScreen \(name)]", whole) }
  // The keyboard sizes itself from these.
  let turned: @convention(block) (AnyObject, Int) -> CGRect = { _, _ in Device.screen }
  for name in ["_boundsForInterfaceOrientation:", "_mainSceneBoundsForInterfaceOrientation:",
    "_unjailedReferenceBoundsForInterfaceOrientation:"]
  { replace("-[UIScreen \(name)]", turned) }
  for name in ["nativeBounds", "_nativeDisplayBounds", "_unjailedReferenceBoundsInPixels"] {
    replace("-[UIScreen \(name)]", { _ in Device.pixels } as Rect)
  }
  // The keyboard sizes its emoji and dictation buttons in millimetres.
  let pointsPerInch = Device.pixelsPerInch / Device.scale
  replace("-[UIScreen _pointsPerInch]", { _ in pointsPerInch } as Number)
  replace("-[UIScreen _nativePointsPerMillimeter]", { _ in pointsPerInch / 25.4 } as Number)
  for name in ["scale", "_scale", "nativeScale", "_nativeScale"] {
    replace("-[UIScreen \(name)]", { _ in Device.scale } as Number)
  }
  replace("-[UIScreen gamut]", { _ in UIDisplayGamut.P3.rawValue } as Whole)
}

// UIKit learns these from SpringBoard.
private func edges() {
  replace("-[UIScreen _exclusionArea]", { _ in island } as Object)
  let insets: @convention(block) (AnyObject, Bool) -> UIEdgeInsets = { _, _ in Device.safe }
  replace("-[UIWindow _sceneSafeAreaInsetsIncludingStatusBar:]", insets)
  for name in ["_displayCornerRadius", "_displayCornerRadiusIgnoringZoom", "_traitCollectionDisplayCornerRadius"] {
    replace("-[UIScreen \(name)]", { _ in Device.corner } as Number)
  }
}

// Keep every drawing context in this process. Its own default is the Mac's live WindowServer.
private func localContexts() {
  typealias Make = @convention(c) (AnyObject, Selector, AnyObject?) -> AnyObject?
  let (make, local) = send("+[CAContext localContextWithOptions:]", Make.self)
  let here: @convention(block) (AnyObject, AnyObject?) -> AnyObject? = { me, options in make(me, local, options) }
  replace("+[CAContext remoteContextWithOptions:]", here)
}

// No dictation service runs here, and without these answers UIKit keeps asking for one.
private func noDictation() {
  replace("+[UIDictationController dictationIsFunctional]", { _ in false } as Flag)
  let nothing: @convention(block) (AnyObject, AnyObject?) -> Void = { _, _ in }
  replace("-[UIDictationConnection dictationConnnectionDidChangeAvailability:]", nothing)
}

// The screen keyboard. On a phone SpringBoard, BackBoard and a keyboard service each have a say
// in it; here UIKit draws it in this process.
private func screenKeyboard() {
  // No hardware keyboard is attached. With no BackBoard to say so, UIKit would assume one.
  replace("-[UIKeyboardImpl _shouldMinimizeForHardwareKeyboard]", { _ in false } as Flag)
  replace("+[UIKeyboard shouldMinimizeForHardwareKeyboard]", { _ in false } as Flag)
  // This scene is where key events end. UIKit waits for a server to say so before it hands the
  // field in focus to the keyboard.
  replace("-[_UIKeyboardFocusAssistant isFinalSceneInDeferringTargetChain]", { _ in true } as Flag)
  replace("-[_UIKeyboardFocusAssistant isAncestorOfDeferringTargetChain]", { _ in true } as Flag)
  // No service shares one keyboard between apps, and none hosts the suggestions over the keys.
  replace("+[_UIRemoteKeyboards enabled]", { _ in false } as Flag)
  replace("-[UIPredictionViewController _lazilyCreateHostedView]", { _ in } as @convention(block) (AnyObject) -> Void)
}

// A new install has not been asked for the camera yet. With no privacy service here, iOS would
// say the person refused.
private func cameraNotAsked() {
  let notAsked: @convention(block) (AnyObject, AnyObject?) -> Int = { _, _ in 0 }
  if objc_getClass("AVCaptureDevice") != nil {
    replace("+[AVCaptureDevice authorizationStatusForMediaType:]", notAsked)
  }
}

// UIKit holds a new sheet or alert back until the scene's first commit is confirmed by a server.
private func presentNow() {
  replace("+[UIViewController _shouldDeferTransitions]", { _ in false } as Flag)
  replace("+[UIPresentationController _shouldDeferTransitions]", { _ in false } as Flag)
}

func phoneScene() -> UIWindowScene {
  Private.check()
  localContexts()
  screenSize()
  edges()
  noDictation()
  presentNow()
  cameraNotAsked()
  screenKeyboard()
  phoneClock()
  phoneDisplay()
  replace("+[BKSHIDEventDeliveryManager sharedInstance]", { _ in absent } as Object)
  function("UIApplicationInstantiateSingleton()", (@convention(c) (AnyClass) -> Void).self)(UIApplication.self)
  // The app is always in front. React Native asks the application, SwiftUI the scene.
  replace("-[UIScene activationState]", { _ in 0 } as Whole)
  replace("-[UIApplication applicationState]", { _ in 0 } as Whole)
  let main = UIScreen.main
  let (setScale, scale) = send("-[UIScreen _setScale:]", (@convention(c) (AnyObject, Selector, CGFloat) -> Void).self)
  setScale(main, scale, Device.scale)
  let (update, traits) = send("-[UIScreen _updateTraits]", (@convention(c) (AnyObject, Selector) -> Void).self)
  update(main, traits)
  typealias Scene = @convention(c) (AnyClass, Selector, AnyObject, Bool) -> UIWindowScene
  let (make, name) = send("+[UIWindowScene _unassociatedWindowSceneForScreen:create:]", Scene.self)
  return make(UIWindowScene.self, name, main, true)
}

// A portal shows another layer, and an archive drops that link. Name both ends so that
// Composite.swift can join them again. Names last from picture to picture, so no number is used
// twice.
private var portals = 0
private let portal: AnyClass? = objc_getClass("CAPortalLayer") as? AnyClass
private let sourceKey = NSStringFromSelector(Private.selector("-[CAPortalLayer sourceLayer]"))

private func namePortals(_ layer: CALayer) {
  if let portal, layer.isKind(of: portal), let source = layer.value(forKey: sourceKey) as? CALayer {
    if source.name?.hasPrefix("source-") != true {
      portals += 1
      source.name = "source-\(portals)"
    }
    layer.name = "portal-" + source.name!
  }
  for child in layer.sublayers ?? [] { namePortals(child) }
}

private let encode = function(
  "CAEncodeLayerTreeWithInfo()", (@convention(c) (CALayer, NSDictionary?) -> NSData?).self)

/// The layer tree as an archive that the Mac's Core Animation can draw.
func phoneLayers(_ layer: CALayer) -> Data? {
  namePortals(layer)
  return encode(layer, nil) as Data?
}
