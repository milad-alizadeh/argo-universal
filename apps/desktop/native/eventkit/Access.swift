import Darwin
import EventKit
import Foundation

let store = EKEventStore()

func statusName(_ status: EKAuthorizationStatus) -> String {
  switch status {
  case .notDetermined: return "notDetermined"
  case .restricted: return "restricted"
  case .denied: return "denied"
  case .fullAccess: return "fullAccess"
  case .writeOnly: return "writeOnly"
  @unknown default: return "unknown"
  }
}

private typealias ResponsibleFor = @convention(c) (pid_t) -> pid_t

/*
 * Whether macOS holds this run responsible for itself: what happens once the Argo app quits and the Server keeps
 * running (ADR-0082). macOS then asks about and keeps grants under argo-eventkit, not Argo, so nothing Argo was
 * allowed reaches it. libsystem exports the lookup without declaring it; where it is missing, assume Argo is.
 */
private func respondsForItself() -> Bool {
  guard let symbol = dlsym(dlopen(nil, RTLD_NOW), "responsibility_get_pid_responsible_for_pid") else {
    return false
  }
  let responsibleFor = unsafeBitCast(symbol, to: ResponsibleFor.self)
  return responsibleFor(getpid()) == getpid()
}

private let restartFromApp =
  "Argo's Server is running without the Argo app, so macOS will not let it use Calendar or Reminders. Ask the person to quit the Server and start it again from the Argo app on this Mac."

func requireAttribution() throws {
  if respondsForItself() { throw Failure.notAttributed(restartFromApp) }
}

func requireAccess(_ type: EKEntityType) throws {
  let what = type == .event ? "Calendar" : "Reminders"
  let status = EKEventStore.authorizationStatus(for: type)
  if status == .fullAccess { return }
  try requireAttribution()
  switch status {
  case .notDetermined:
    throw Failure.notDetermined("Argo has not been given access to \(what). Ask the person to press Connect on the Apple Calendar page in Argo on this Mac.")
  case .writeOnly:
    throw Failure.writeOnly("Argo can only add to \(what). Ask the person to give Argo full access in System Settings › Privacy & Security › \(what).")
  default:
    throw Failure.denied("Argo is not allowed to use \(what). Ask the person to allow Argo in System Settings › Privacy & Security › \(what), with the Argo app open.")
  }
}

// The person may be away from the Mac, so an unanswered prompt gives up well inside the Plugin's 25 s.
private let promptLimitSeconds = 15

// Asks for both at once, so the two prompts share one wait.
func requestAccess() throws -> [String: Any] {
  try requireAttribution()
  let answered = DispatchGroup()
  for type in [EKEntityType.event, .reminder] where EKEventStore.authorizationStatus(for: type) == .notDetermined {
    answered.enter()
    let ask = type == .event ? store.requestFullAccessToEvents : store.requestFullAccessToReminders
    ask { _, _ in answered.leave() }
  }
  let timedOut = answered.wait(timeout: .now() + .seconds(promptLimitSeconds)) == .timedOut
  let status = { (type: EKEntityType) -> String in
    let status = EKEventStore.authorizationStatus(for: type)
    return timedOut && status == .notDetermined ? "unanswered" : statusName(status)
  }
  return ["events": status(.event), "reminders": status(.reminder)]
}

func accessStatus() -> [String: Any] {
  [
    "events": statusName(EKEventStore.authorizationStatus(for: .event)),
    "reminders": statusName(EKEventStore.authorizationStatus(for: .reminder)),
    "attributed": !respondsForItself(),
  ]
}
