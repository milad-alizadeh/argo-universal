import Foundation

/*
 * What this App was continued with and JavaScript has not asked for yet. One that starts the App arrives before
 * JavaScript runs, so it is held here for the process, not by the module. A newer one of a type replaces the older.
 */
final class ContinuedActivities: @unchecked Sendable {
  static let shared = ContinuedActivities()

  // The system hands activities over on the main thread, and JavaScript takes them on its own.
  private let lock = NSLock()
  private var held: [String: [String: Any]] = [:]
  private var listener: (() -> Void)?

  func hold(_ activityType: String, _ userInfo: [String: Any]) {
    let listener = lock.withLock {
      held[activityType] = userInfo
      return self.listener
    }
    listener?()
  }

  func take(_ activityType: String) -> [String: Any]? {
    lock.withLock { held.removeValue(forKey: activityType) }
  }

  func listen(_ listener: (() -> Void)?) {
    lock.withLock { self.listener = listener }
  }
}
