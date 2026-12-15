import EventKit
import Foundation

func accountType(_ source: EKSource?) -> String {
  guard let source else { return "unknown" }
  switch source.sourceType {
  case .local: return "local"
  case .exchange: return "exchange"
  case .calDAV: return source.title == "iCloud" ? "iCloud" : "calDAV"
  case .mobileMe: return "iCloud"
  case .subscribed: return "subscribed"
  case .birthdays: return "birthdays"
  @unknown default: return "unknown"
  }
}

// What every answer says of the calendar or list an item is in, so the Agent knows whether it reaches the iPhone.
func placeJSON(_ calendar: EKCalendar?) -> [String: Any] {
  [
    "account": calendar?.source?.title ?? NSNull(), "accountType": accountType(calendar?.source),
    "writable": calendar?.allowsContentModifications ?? false,
  ]
}

private func colourText(_ calendar: EKCalendar) -> Any {
  guard let srgb = CGColorSpace(name: CGColorSpace.sRGB),
    let colour = calendar.cgColor.converted(to: srgb, intent: .defaultIntent, options: nil),
    let channels = colour.components, channels.count >= 3
  else { return NSNull() }
  return String(format: "#%02X%02X%02X", Int(channels[0] * 255), Int(channels[1] * 255), Int(channels[2] * 255))
}

func calendarJSON(_ calendar: EKCalendar, isDefault: Bool) -> [String: Any] {
  placeJSON(calendar).merging([
    "id": calendar.calendarIdentifier, "title": calendar.title, "isDefault": isDefault, "colour": colourText(calendar),
  ]) { $1 }
}

func calendar(_ id: String, _ type: EKEntityType) throws -> EKCalendar {
  let kind = type == .event ? "calendar" : "reminders list"
  guard let calendar = store.calendar(withIdentifier: id),
    calendar.allowedEntityTypes.contains(type == .event ? .event : .reminder)
  else { throw Failure.notFound("No \(kind) has id \(id).") }
  return calendar
}

@discardableResult
func writable(_ calendar: EKCalendar?) throws -> EKCalendar? {
  if let calendar, !calendar.allowsContentModifications { throw Failure.readOnly("\(calendar.title) cannot be changed.") }
  return calendar
}

func calendars(_ ids: String?, _ type: EKEntityType) throws -> [EKCalendar]? {
  guard let ids, !ids.isEmpty else { return nil }
  return try ids.split(separator: ",").map { try calendar($0.trimmingCharacters(in: .whitespaces), type) }
}

func listCalendars(_ type: EKEntityType) -> [[String: Any]] {
  let fallback = (type == .event ? store.defaultCalendarForNewEvents : store.defaultCalendarForNewReminders())?
    .calendarIdentifier
  return store.calendars(for: type).map { calendarJSON($0, isDefault: $0.calendarIdentifier == fallback) }
}

func matches(_ search: String?, _ fields: String?...) -> Bool {
  guard let search, !search.isEmpty else { return true }
  return fields.contains { $0?.localizedCaseInsensitiveContains(search) ?? false }
}

func parseURL(_ text: String) throws -> URL? {
  if text.isEmpty { return nil }
  guard let url = URL(string: text), url.scheme != nil else { throw Failure.badInput("url is not a URL.") }
  return url
}
