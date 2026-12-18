import UIKit

// Scene commits are local. No SpringBoard transaction will finish an implicit
// appearance for a navigation controller added to an already visible parent.
private func state(_ controller: UIViewController) -> Int {
  let name = sel_getUid("_appearState")
  guard controller.responds(to: name) else { return -1 }
  typealias Read = @convention(c) (AnyObject, Selector) -> Int
  return unsafeBitCast(controller.method(for: name), to: Read.self)(controller, name)
}

private var scheduled = false
private func observeAttachment() {
  guard !scheduled else { return }
  scheduled = true
  let observer = CFRunLoopObserverCreateWithHandler(nil, CFRunLoopActivity.beforeWaiting.rawValue,
                                                    true, Int.max) { observer, _ in
    for window in phoneWindows() where window.isKeyWindow {
      guard let root = window.rootViewController else { continue }
      for host in root.children where state(host) == 2 && host.transitionCoordinator == nil {
        for case let child as UINavigationController in host.children {
          let explicit = sel_getUid("inExplicitAppearanceTransition")
          let finish = sel_getUid("__viewDidAppear:")
          typealias Test = @convention(c) (AnyObject, Selector) -> Bool
          typealias End = @convention(c) (AnyObject, Selector, Bool) -> Void
          guard child.viewIfLoaded?.window === window, child.transitionCoordinator == nil,
                state(child) == 1, child.responds(to: explicit), child.responds(to: finish),
                !unsafeBitCast(child.method(for: explicit), to: Test.self)(child, explicit) else { continue }
          CFRunLoopObserverInvalidate(observer)
          scheduled = false
          unsafeBitCast(child.method(for: finish), to: End.self)(child, finish, false)
          fputs("input: attached \(NSStringFromClass(type(of: child))) \(state(child))\n", stderr)
          return
        }
      }
    }
  }
  CFRunLoopAddObserver(CFRunLoopGetMain(), observer, .commonModes)
}

// The window root presents on behalf of a nested SwiftUI presenter. Only
// dismiss its alert after that presenter is actually released.
private final class AlertLifetime: NSObject {
  weak var alert: UIAlertController?
  deinit {
    DispatchQueue.main.async { [weak alert] in
      guard let alert, let root = alert.presentingViewController, root.presentedViewController === alert,
            alert.presentedViewController == nil, !alert.isBeingPresented, !alert.isBeingDismissed,
            alert.transitionCoordinator == nil, alert.viewIfLoaded?.window != nil, state(alert) == 2 else { return }
      alert.dismiss(animated: true) {
        if alert.viewIfLoaded?.window == nil && alert.presentingViewController == nil {
          fputs("input: dismissed\n", stderr)
          observeAttachment()
        }
      }
    }
  }
}

private let roots = NSHashTable<UIViewController>.weakObjects()
private func attach(_ window: UIWindow) {
  guard window.isKeyWindow, !window.isHidden, let root = window.rootViewController,
        root.viewIfLoaded?.window != nil, !roots.contains(root) else { return }
  roots.add(root)
  root.beginAppearanceTransition(true, animated: false)
  root.endAppearanceTransition()
}

func observeScene() {
  preserveNavigation()
  let show = #selector(UIViewController.present(_:animated:completion:))
  let method = class_getInstanceMethod(UIViewController.self, show)!
  typealias Present = @convention(c) (UIViewController, Selector, UIViewController, Bool, AnyObject?) -> Void
  let present = unsafeBitCast(method_getImplementation(method), to: Present.self)
  let observe: @convention(block) (UIViewController, UIViewController, Bool, AnyObject?) -> Void = {
    source, child, animated, done in
    if let alert = child as? UIAlertController, source.parent != nil, source.viewIfLoaded?.window != nil,
       NSStringFromClass(type(of: alert)) == "SwiftUI.PlatformAlertController" {
      let lifetime = AlertLifetime()
      lifetime.alert = alert
      objc_setAssociatedObject(source, Unmanaged.passUnretained(lifetime).toOpaque(), lifetime, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
    }
    present(source, show, child, animated, done)
  }
  method_setImplementation(method, imp_implementationWithBlock(observe))
  observeAttachment()
  phoneWindows().forEach(attach)
  _ = NotificationCenter.default.addObserver(forName: UIWindow.didBecomeKeyNotification, object: nil, queue: nil) {
    if let window = $0.object as? UIWindow { attach(window) }
  }
}

// UIKit 27.2 in an unassociated scene resolves even explicitly animated
// RN push/pop requests to zero. Preserve the requested direction only for
// the active synchronous request. UIKit still chooses and runs the animator.
private weak var requesting: UINavigationController?
private var requested: Int32 = 0

private func preserveNavigation() {
  let effective = sel_getUid("_effectiveTransitionForTransition:")
  let push = #selector(UINavigationController.pushViewController(_:animated:))
  let pop = #selector(UINavigationController.popViewController(animated:))
  guard let owner = NSClassFromString("RNSNavigationController"),
        let resolution = class_getInstanceMethod(owner, effective),
        let signature = method_getTypeEncoding(resolution),
        String(cString:signature) == "i20@0:8i16",
        let forward = class_getInstanceMethod(owner, push),
        let back = class_getInstanceMethod(owner, pop) else { return }
  typealias Resolve = @convention(c) (UINavigationController, Selector, Int32) -> Int32
  typealias Forward = @convention(c) (UINavigationController, Selector, UIViewController, Bool) -> Void
  typealias Back = @convention(c) (UINavigationController, Selector, Bool) -> UIViewController?
  let original = unsafeBitCast(method_getImplementation(resolution), to: Resolve.self)
  let add = unsafeBitCast(method_getImplementation(forward), to: Forward.self)
  let remove = unsafeBitCast(method_getImplementation(back), to: Back.self)
  let resolve: @convention(block) (UINavigationController, Int32) -> Int32 = { controller, direction in
    let result = original(controller, effective, direction)
    guard result == 0, controller === requesting, direction == requested,
          let window = controller.viewIfLoaded?.window, window.isKeyWindow, !window.isHidden,
          window.windowScene?.activationState == .foregroundActive,
          UIView.areAnimationsEnabled, !UIAccessibility.isReduceMotionEnabled,
          controller.transitionCoordinator == nil, controller.interactivePopGestureRecognizer?.state == .possible,
          state(controller) == 2 else { return result }
    fputs("input: preserving direction \(direction)\n", stderr)
    return direction
  }
  let pushScreen: @convention(block) (UINavigationController, UIViewController, Bool) -> Void = {
    controller, screen, animated in
    let previous = (requesting,requested)
    defer { (requesting,requested) = previous }
    requesting = animated ? controller : nil
    requested = 1
    add(controller, push, screen, animated)
  }
  let popScreen: @convention(block) (UINavigationController, Bool) -> UIViewController? = { controller, animated in
    let previous = (requesting,requested)
    defer { (requesting,requested) = previous }
    requesting = animated ? controller : nil
    requested = 2
    return remove(controller, pop, animated)
  }
  class_replaceMethod(owner,effective,imp_implementationWithBlock(resolve),signature)
  class_replaceMethod(owner,push,imp_implementationWithBlock(pushScreen),method_getTypeEncoding(forward))
  class_replaceMethod(owner,pop,imp_implementationWithBlock(popScreen),method_getTypeEncoding(back))
}
