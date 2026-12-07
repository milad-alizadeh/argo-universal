import ExpoModulesCore
import OSLog

private let logger = Logger(subsystem: "dev.argo.app", category: "apple-handoff")

/*
 * Apple Handoff on iOS (ADR-0076): holds the App's one user activity, whose content JavaScript decides, and gives
 * JavaScript the activity the App was continued with.
 */
public final class ArgoAppleHandoffModule: Module {
  private var activity: NSUserActivity?

  public func definition() -> ModuleDefinition {
    Name("ArgoAppleHandoff")

    Events("onContinue")

    // Synchronous, so a listener that goes away cannot lose what it asked for.
    Function("takeContinued") { (activityType: String) -> [String: Any]? in
      ContinuedActivities.shared.take(activityType)
    }

    OnStartObserving {
      ContinuedActivities.shared.listen { [weak self] in
        self?.sendEvent("onContinue")
      }
    }

    OnStopObserving {
      ContinuedActivities.shared.listen(nil)
    }

    AsyncFunction("offer") { (activityType: String, userInfo: [String: Any]?) in
      self.offer(activityType, userInfo)
    }.runOnQueue(.main)

    // The system offers the App in front, so the activity is made current again on the way back.
    OnAppBecomesActive {
      self.activity?.becomeCurrent()
    }

    OnDestroy {
      ContinuedActivities.shared.listen(nil)
      self.activity?.invalidate()
    }
  }

  private func offer(_ activityType: String, _ userInfo: [String: Any]?) {
    guard let userInfo else {
      activity?.invalidate()
      activity = nil
      logger.debug("Offering nothing")
      return
    }

    let current = activity ?? NSUserActivity(activityType: activityType)
    current.isEligibleForHandoff = true
    // Only the keys named here are sure to arrive on the other Device.
    current.requiredUserInfoKeys = Set(userInfo.keys)
    current.userInfo = userInfo
    current.becomeCurrent()
    activity = current
    // The place names a Server and what is on it, so it stays private in the log.
    logger.debug("Offering \(current.activityType, privacy: .public) \(String(describing: userInfo), privacy: .private)")
  }
}
