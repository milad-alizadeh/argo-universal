import ExpoModulesCore
import OSLog

private let logger = Logger(subsystem: "app.argo.dev", category: "apple-handoff")

// Takes the activities of the types the App declares, whether they start it or reach it while it runs.
public class ArgoAppleHandoffAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    continue userActivity: NSUserActivity,
    restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void
  ) -> Bool {
    let declared = Bundle.main.object(forInfoDictionaryKey: "NSUserActivityTypes") as? [String]
    let ours = declared?.contains(userActivity.activityType) == true

    if ours {
      let userInfo = userActivity.userInfo as? [String: Any] ?? [:]
      logger.debug("Continuing \(userActivity.activityType, privacy: .public)")
      ContinuedActivities.shared.hold(userActivity.activityType, userInfo)
    }

    // The manager waits for every subscriber's answer here, ours or not.
    restorationHandler(nil)
    return ours
  }
}
