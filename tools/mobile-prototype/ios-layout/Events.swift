// Starts UIKit's own touch pipeline. UIApplicationMain would do this, then wait for SpringBoard.
import UIKit

typealias Pointer = UnsafeMutableRawPointer

// Touches come from phoneTouch below. There is no BackBoard to send any.
typealias Register = @convention(c) (Pointer?, Pointer?, Pointer?, Pointer?) -> Void
@_extern(c, "BKSHIDEventRegisterEventCallbackOnQueue")
func backBoardRegister(_ callback: Pointer?, _ owner: Pointer?, _ context: Pointer?, _ queue: Pointer?)
@_cdecl("phone_no_backboard")
func noBackBoard(_ callback: Pointer?, _ owner: Pointer?, _ context: Pointer?, _ queue: Pointer?) {}
// dyld reads this pair when it loads the library: ours, then the one it stands in for.
@section("__DATA,__interpose") @used
let registerTaken: (Register, Register) = (noBackBoard, backBoardRegister)

private var fetcher: AnyObject?

/// Call before -[UIApplication _run], which attaches the fetcher to the main run loop.
func phoneEvents() {
  CFRunLoopAddCommonMode(CFRunLoopGetMain(), CFRunLoopMode(RunLoop.Mode.tracking.rawValue as CFString))
  guard let start = Private.hidden("UIKitCore`__UIUpdateSchedulerStart"),
    let scheduler = Private.hidden("UIKitCore`__UIUpdateCycleMainScheduler"),
    Private.method("-[UIEventFetcher initWithWorkloopConfigurationBlock:]") != nil
  else {
    fputs("ios-layout: this UIKit starts its touches another way\n", stderr)
    return
  }
  unsafeBitCast(start, to: (@convention(c) (Pointer) -> Void).self)(scheduler)
  // The initialiser takes over the reference that alloc returns, so both go by plain pointers.
  typealias Alloc = @convention(c) (AnyClass, Selector) -> Pointer
  typealias Make = @convention(c) (Pointer, Selector, @convention(block) (AnyObject?) -> Void) -> Pointer
  let (make, name) = send("-[UIEventFetcher initWithWorkloopConfigurationBlock:]", Make.self)
  let blank = unsafeBitCast(make, to: Alloc.self)(objc_getClass("UIEventFetcher") as! AnyClass, sel_getUid("alloc"))
  let made = Unmanaged<AnyObject>.fromOpaque(make(blank, name) { _ in }).takeRetainedValue()
  fetcher = made
  Private.selector("-[UIEventFetcher _receiveHIDEvent:]")
  let slot = class_getInstanceVariable(UIApplication.self, "_eventFetcher")!
  object_setIvarWithStrongDefault(UIApplication.shared, slot, made)
}

/// Hands UIKit one event as the touch screen's driver would.
func phoneTouch(_ event: Pointer) {
  typealias Receive = @convention(c) (AnyObject, Selector, Pointer) -> Void
  let (receive, name) = send("-[UIEventFetcher _receiveHIDEvent:]", Receive.self)
  if let fetcher { receive(fetcher, name, event) }
}

/// Scrolling puts the run loop in a mode of its own, on top of a stack that SpringBoard's reply
/// would have set up. This loop always runs in the mode on top.
func phoneRun() -> Never {
  let loop = Private.hidden("GraphicsServices`___eventRunLoop")!.assumingMemoryBound(to: Pointer?.self)
  let modes = Private.hidden("GraphicsServices`___runLoopModeStack")!.assumingMemoryBound(to: Pointer?.self)
  let push = unsafeBitCast(
    Private.hidden("GraphicsServices`_GSEventPushRunLoopMode")!, to: (@convention(c) (CFString) -> Void).self)
  loop.pointee = Unmanaged.passUnretained(CFRunLoopGetMain()).toOpaque()
  push(CFRunLoopMode.defaultMode.rawValue)
  while true {
    autoreleasepool {
      var mode = CFRunLoopMode.defaultMode
      if let stack = modes.pointee {
        let list = Unmanaged<CFArray>.fromOpaque(stack).takeUnretainedValue()
        let last = CFArrayGetCount(list) - 1
        if last >= 0 {
          let top = Unmanaged<CFString>.fromOpaque(CFArrayGetValueAtIndex(list, last)).takeUnretainedValue()
          mode = CFRunLoopMode(top)
        }
      }
      if CFRunLoopRunInMode(mode, 1e9, false) == .finished { usleep(1000) }
    }
  }
}
