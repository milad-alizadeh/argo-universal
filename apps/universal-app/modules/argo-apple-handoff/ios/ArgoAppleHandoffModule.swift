import ExpoModulesCore
import OSLog

private let logger = Logger(subsystem: "dev.argo.app", category: "apple-handoff")

// Holds the App's one user activity for Apple Handoff (ADR-0076). JavaScript decides what it carries.
public final class ArgoAppleHandoffModule: Module {
  private var activity: NSUserActivity?

  public func definition() -> ModuleDefinition {
    Name("ArgoAppleHandoff")

    AsyncFunction("offer") { (activityType: String, userInfo: [String: Any]?) in
      self.offer(activityType, userInfo)
    }.runOnQueue(.main)

    // The system offers the App in front, so the activity is made current again on the way back.
    OnAppBecomesActive {
      self.activity?.becomeCurrent()
    }

    OnDestroy {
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
