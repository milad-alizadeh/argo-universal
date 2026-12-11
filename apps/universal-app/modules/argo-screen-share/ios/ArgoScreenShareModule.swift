import ExpoModulesCore
#if canImport(ScreenCaptureKit)
import ScreenCaptureKit
#endif

/*
 * A Screen share from the iPhone (ADR-0064, proposed): iOS 27 and later only, through ScreenCaptureKit and the
 * system's own picker. Below 27, and on a simulator whose SDK has no ScreenCaptureKit, it reports itself
 * unavailable, and the App offers no share.
 */
public final class ArgoScreenShareModule: Module {
  private var share: AnyObject?

  public func definition() -> ModuleDefinition {
    Name("ArgoScreenShare")

    Events("onStopped")

    // Whether this iOS has the picker at all. Whether the device allows a recording is asked on main, when the person starts one.
    Function("isAvailable") { () -> Bool in
      #if canImport(ScreenCaptureKit)
      if #available(iOS 27.0, *) { return true }
      #endif

      return false
    }

    AsyncFunction("start") { (promise: Promise) in
      #if canImport(ScreenCaptureKit)
      guard #available(iOS 27.0, *) else {
        promise.resolve(false)

        return
      }

      let available = SCContentSharingPicker.shared.isAvailable

      NSLog("ArgoScreenShare: picker available %@", available ? "yes" : "no")

      guard available else {
        promise.reject("E_SCREEN_SHARE_UNAVAILABLE", "Screen recording is not available on this device")

        return
      }

      // The system has one picker, so a running share stops before the next one is asked for.
      let replaced = self.share != nil

      self.stopShare()

      let next = ScreenShare(onStopped: { [weak self] detail in
        self?.share = nil
        self?.sendEvent("onStopped", ["detail": detail])
      })

      self.share = next
      next.start { [weak self] outcome in
        if outcome != .shared, self?.share === next { self?.share = nil }

        // The share this one replaced is gone even when the new one never started, so the App must not show it running.
        if outcome != .shared, replaced {
          self?.sendEvent("onStopped", ["detail": "a new share was asked for and did not start"])
        }

        switch outcome {
        case .shared: promise.resolve(true)
        case .declined: promise.resolve(false)
        // A failure after the person allowed the share is shown to them, never taken for a Cancel.
        case .failed(let detail): promise.reject("E_SCREEN_SHARE_FAILED", detail)
        }
      }
      #else
      promise.resolve(false)
      #endif
    }.runOnQueue(.main)

    AsyncFunction("frame") { () -> String? in
      #if canImport(ScreenCaptureKit)
      guard #available(iOS 27.0, *) else { return nil }

      return (self.share as? ScreenShare)?.frame()
      #else
      return nil
      #endif
    }

    // A synchronous Function runs on the JavaScript thread, so the share's state is touched on main.
    Function("stop") {
      DispatchQueue.main.async { self.stopShare() }
    }

    OnDestroy {
      self.stopShare()
    }
  }

  private func stopShare() {
    #if canImport(ScreenCaptureKit)
    if #available(iOS 27.0, *) { (share as? ScreenShare)?.stop() }
    #endif

    share = nil
  }
}
