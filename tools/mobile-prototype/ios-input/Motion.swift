import UIKit

private var sampling: Motion?
private let screens = NSMapTable<UIViewController, NSNumber>.weakToStrongObjects()
private var serial = 0

private func number(_ controller: UIViewController) -> Int {
  if let value = screens.object(forKey: controller) { return value.intValue }
  serial += 1
  screens.setObject(NSNumber(value:serial), forKey:controller)
  return serial
}

// Observe RNSScreen overrides without modifying any inherited UIKit implementation.
private let installed: Bool = {
  guard let screen = NSClassFromString("RNSScreen"), let base = class_getSuperclass(screen) else { return false }
  for name in ["viewWillAppear:", "viewDidAppear:", "viewWillDisappear:", "viewDidDisappear:"] {
    let selector = NSSelectorFromString(name)
    guard let method = class_getInstanceMethod(screen, selector),
          method != class_getInstanceMethod(base, selector) else { return false }
    typealias Original = @convention(c) (UIViewController, Selector, Bool) -> Void
    let original = unsafeBitCast(method_getImplementation(method), to: Original.self)
    let record: @convention(block) (UIViewController, Bool) -> Void = { controller, animated in
      sampling?.event(controller, name, animated)
      original(controller, selector, animated)
    }
    method_setImplementation(method, imp_implementationWithBlock(record))
  }
  return true
}()

private final class Motion: NSObject {
  let start = CACurrentMediaTime()
  var pushing = false
  var events: [[Any]] = []
  var positions: [[Double]] = []
  weak var front: UIViewController?
  var link: CADisplayLink?
  var appeared = false
  var elapsed: Double { (CACurrentMediaTime()-start)*1000 }

  func event(_ controller: UIViewController, _ name: String, _ animated: Bool) {
    events.append([elapsed, name, number(controller), animated])
    if animated && name == (pushing ? "viewWillAppear:" : "viewWillDisappear:") { front = controller }
    if name == "viewDidAppear:" { appeared = true }
  }

  @objc func sample() {
    guard positions.count < 600, let view = front?.viewIfLoaded,
          let window = view.window?.layer.presentation(), let layer = view.layer.presentation() else { return }
    let x = layer.convert(layer.bounds, to: window).origin.x
    if x.isFinite { positions.append([elapsed, x]) }
  }
}

func motionOrder(_ op: String) -> [String: Any] {
  guard installed else { return ["error":"RNSScreen callbacks unavailable"] }
  if op == "push" || op == "back" {
    guard sampling == nil else { return ["error":"motion already active"] }
    let record = Motion()
    record.pushing = op == "push"
    record.link = CADisplayLink(target:record, selector:#selector(Motion.sample))
    record.link?.add(to:.main, forMode:.common)
    sampling = record
    return ["ok":true]
  }
  guard let record = sampling else { return ["error":"no motion"] }
  if op == "state" { return ["appeared":record.appeared] }
  guard op == "end" else { return ["error":"unknown motion"] }
  record.link?.invalidate()
  sampling = nil
  return ["events":record.events, "positions":record.positions]
}
