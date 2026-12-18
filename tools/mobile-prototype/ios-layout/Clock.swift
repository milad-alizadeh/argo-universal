// Frames. A phone's display sets the pace of every animation; here a 60 Hz timer does.
import UIKit

/// A display link without a display. UIKit's and SwiftUI's animations run on it at 60 Hz.
final class PhoneClock: NSObject {
  @objc var target: AnyObject?
  @objc var selector: Selector?
  @objc var timer: Timer?
  @objc var timestamp: CFTimeInterval = CACurrentMediaTime()
  @objc var preferredFramesPerSecond = 0
  @objc var frameInterval = 0
  @objc var preferredFrameRateRange = CAFrameRateRange()
  private var paused = false

  @objc(isPaused) func isPaused() -> Bool { paused }
  @objc(setPaused:) func setPaused(_ value: Bool) { paused = value }
  @objc func duration() -> CFTimeInterval { Device.frame }
  @objc func maximumRefreshRate() -> CFTimeInterval { Device.frame }
  @objc func targetTimestamp() -> CFTimeInterval { timestamp + Device.frame }
  // SwiftUI transfers its display link between loops after interaction. It requires a display
  // identity even when no hardware display is attached.
  @objc func display() -> Any? { UIScreen.main.value(forKey: "displayConfiguration") }

  // The real class takes more hints than a timer can use. Accept them.
  override class func resolveInstanceMethod(_ name: Selector!) -> Bool {
    addEmptyMethod(self, name, like: CADisplayLink.self) || super.resolveInstanceMethod(name)
  }

  private func tick() {
    guard !paused, let target, let selector else { return }
    timestamp = CACurrentMediaTime()
    _ = target.perform(selector, with: self)
  }

  @objc(addToRunLoop:forMode:) func add(to loop: RunLoop, forMode mode: RunLoop.Mode) {
    if timer == nil {
      timer = Timer(timeInterval: Device.frame, repeats: true) { [weak self] timer in
        if let self { self.tick() } else { timer.invalidate() }
      }
    }
    loop.add(timer!, forMode: mode)
  }

  // Removing a run loop mode must not release the target. Only invalidate does.
  @objc(removeFromRunLoop:forMode:) func remove(from loop: RunLoop, forMode mode: RunLoop.Mode) {
    if let timer { CFRunLoopRemoveTimer(loop.getCFRunLoop(), timer, CFRunLoopMode(mode.rawValue as CFString)) }
  }

  @objc func invalidate() {
    timer?.invalidate()
    timer = nil
    target = nil
  }
}

private func clock(_ target: AnyObject, _ selector: Selector) -> PhoneClock {
  let clock = PhoneClock()
  clock.target = target
  clock.selector = selector
  return clock
}

func phoneClock() {
  typealias Link = @convention(block) (AnyObject, AnyObject, Selector) -> AnyObject
  let link: Link = { _, target, selector in clock(target, selector) }
  let onDisplay: @convention(block) (AnyObject, AnyObject?, AnyObject, Selector) -> AnyObject = {
    _, _, target, selector in clock(target, selector)
  }
  replace("+[CADisplayLink displayLinkWithTarget:selector:]", link)
  replace("+[CADisplayLink displayLinkWithDisplay:target:selector:]", onDisplay)
  replace("-[UIScreen displayLinkWithTarget:selector:]", link)
  replace("-[UIScreen maximumFramesPerSecond]", { _ in 60 } as Whole)
}

/// Answers as another class would. What a subclass does not answer is zero or nil.
class StandIn: NSObject {
  class var original: AnyClass? { nil }
  override class func resolveInstanceMethod(_ name: Selector!) -> Bool {
    addEmptyMethod(self, name, like: original) || super.resolveInstanceMethod(name)
  }
}

/// The panel. UIKit paces its updates by its refresh rate, and runs without a pause when it has
/// none.
final class PhonePanel: StandIn {
  override class var original: AnyClass? { objc_getClass("CADisplay") as? AnyClass }
  @objc func displayId() -> UInt32 { 1 }
  @objc func heartbeatRate() -> CFTimeInterval { Device.frame }
  @objc func minimumFrameDuration() -> Int { 1 }
  @objc func bounds() -> CGRect { Device.pixels }
  @objc func name() -> String { "LCD" }
  @objc func deviceName() -> String { "primary" }
}

/// The screen's description.
final class PhoneDisplay: StandIn {
  override class var original: AnyClass? { Private.type("FBSDisplayConfiguration") }
  @objc func bounds() -> CGRect { Device.screen }
  @objc func scale() -> CGFloat { Device.scale }
  @objc func pointScale() -> CGFloat { Device.scale }
}

private let display = PhoneDisplay()
private let panel = PhonePanel()

/// The end of the frame that follows a time, on a fixed 60 Hz grid.
private func frameAfter(_ time: CFTimeInterval) -> CFTimeInterval {
  (floor(time / Device.frame) + 1) * Device.frame
}

// UIKit asks this object when its next frame is due. Its own answer comes from the hardware.
private func frames() {
  let source = "-[CADynamicFrameRateSource "
  replace(source + "initWithDisplay:]", { me, _ in me } as @convention(block) (AnyObject, AnyObject?) -> AnyObject)
  replace(source + "setPaused:]", { _, _ in } as @convention(block) (AnyObject, Bool) -> Void)
  replace(source + "isPaused]", { _ in false } as Flag)
  replace(
    source + "setHighFrameRateReasons:count:]",
    { _, _, _ in } as @convention(block) (AnyObject, UnsafeRawPointer?, UInt) -> Void)
  replace(
    source + "setPreferredFrameRateRange:]",
    { _, _ in } as @convention(block) (AnyObject, CAFrameRateRange) -> Void)
  replace(
    source + "commitDeadline]",
    { _ in frameAfter(CACurrentMediaTime()) } as @convention(block) (AnyObject) -> CFTimeInterval)
  replace(
    source + "commitDeadlineAfterTimestamp:]",
    { _, time in frameAfter(time) } as @convention(block) (AnyObject, CFTimeInterval) -> CFTimeInterval)
}

func phoneDisplay() {
  frames()
  replace("-[UIScreen displayConfiguration]", { _ in display } as Object)
  replace("+[CADisplay mainDisplay]", { _ in panel } as Object)
}
