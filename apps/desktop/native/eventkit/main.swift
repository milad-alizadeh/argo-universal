// argo-eventkit: Apple Reminders and Calendar through EventKit, for the Apple Calendar Plugin (ADR-0082).
//
// One verb per run, `argo-eventkit <verb>`, with the verb's params as one JSON object on stdin. It writes one
// JSON object to stdout: `{"ok":true,"result":…}` or `{"ok":false,"error":{"code":…,"message":…}}`, and exits
// with the code below. Only `access.request` asks macOS for access; every other verb checks it and never prompts.
// It never disclaims responsibility, so macOS asks for and keeps the grant under Argo.app, which started it.

import EventKit
import Foundation

// MARK: Answers

enum Failure: Error {
  case badInput(String)
  case notDetermined(String)
  case denied(String)
  case writeOnly(String)
  case notFound(String)
  case readOnly(String)
  case failed(String)

  var code: String {
    switch self {
    case .badInput: return "badInput"
    case .notDetermined: return "notDetermined"
    case .denied: return "denied"
    case .writeOnly: return "writeOnly"
    case .notFound: return "notFound"
    case .readOnly: return "readOnly"
    case .failed: return "failed"
    }
  }

  var exitCode: Int32 {
    switch self {
    case .failed: return 1
    case .badInput: return 2
    case .notDetermined: return 3
    case .denied: return 4
    case .writeOnly: return 5
    case .notFound: return 6
    case .readOnly: return 7
    }
  }

  var message: String {
    switch self {
    case .badInput(let m), .notDetermined(let m), .denied(let m), .writeOnly(let m),
      .notFound(let m), .readOnly(let m), .failed(let m):
      return m
    }
  }
}

func write(_ object: [String: Any]) {
  let data = (try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])) ?? Data("{}".utf8)
  FileHandle.standardOutput.write(data)
  FileHandle.standardOutput.write(Data("\n".utf8))
}

// MARK: Params

struct Params {
  let values: [String: Any]

  func has(_ key: String) -> Bool { values[key] != nil && !(values[key] is NSNull) }

  func string(_ key: String) throws -> String? {
    guard has(key) else { return nil }
    guard let value = values[key] as? String else { throw Failure.badInput("\(key) must be a string.") }
    return value
  }

  func required(_ key: String) throws -> String {
    guard let value = try string(key), !value.isEmpty else { throw Failure.badInput("\(key) is required.") }
    return value
  }

  func bool(_ key: String) throws -> Bool? {
    guard has(key) else { return nil }
    guard let value = values[key] as? Bool else { throw Failure.badInput("\(key) must be true or false.") }
    return value
  }

  func int(_ key: String) throws -> Int? {
    guard has(key) else { return nil }
    guard let value = values[key] as? NSNumber, value.doubleValue == value.doubleValue.rounded(),
      CFGetTypeID(value) != CFBooleanGetTypeID()
    else { throw Failure.badInput("\(key) must be a whole number.") }
    return value.intValue
  }
}

func readParams() throws -> Params {
  let data = FileHandle.standardInput.readDataToEndOfFile()
  if data.isEmpty { return Params(values: [:]) }
  guard let object = try? JSONSerialization.jsonObject(with: data), let values = object as? [String: Any] else {
    throw Failure.badInput("The input is not a JSON object.")
  }
  return Params(values: values)
}

// MARK: Times

// A date with no time is a day: an all-day event's, or a reminder due that day.
enum When {
  case day(DateComponents)
  case instant(Date, TimeZone)
}

let dayPattern = try! NSRegularExpression(pattern: #"^(\d{4})-(\d{2})-(\d{2})$"#)
let instantPattern = try! NSRegularExpression(
  pattern: #"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$"#)

func parseWhen(_ text: String, key: String) throws -> When {
  let range = NSRange(text.startIndex..., in: text)
  if let match = dayPattern.firstMatch(in: text, range: range) {
    let part = { (i: Int) in Int((text as NSString).substring(with: match.range(at: i)))! }
    var components = DateComponents(year: part(1), month: part(2), day: part(3))
    components.calendar = Calendar(identifier: .gregorian)
    guard components.isValidDate else { throw Failure.badInput("\(key) is not a real date: \(text).") }
    return .day(components)
  }
  guard instantPattern.firstMatch(in: text, range: range) != nil else {
    throw Failure.badInput(
      "\(key) must be ISO 8601 with an offset, such as 2026-12-15T09:00:00+01:00, or a date such as 2026-12-15.")
  }
  var normalised = text
  // ISO8601DateFormatter needs seconds; add them when only hours and minutes were given.
  if normalised.range(of: #"T\d{2}:\d{2}(Z|[+-])"#, options: .regularExpression) != nil {
    normalised = normalised.replacingOccurrences(
      of: #"T(\d{2}:\d{2})(Z|[+-])"#, with: "T$1:00$2", options: .regularExpression)
  }
  let formatter = ISO8601DateFormatter()
  formatter.formatOptions = normalised.contains(".")
    ? [.withInternetDateTime, .withFractionalSeconds] : [.withInternetDateTime]
  guard let date = formatter.date(from: normalised) else { throw Failure.badInput("\(key) is not a real time: \(text).") }
  return .instant(date, offsetZone(normalised) ?? TimeZone.current)
}

func offsetZone(_ text: String) -> TimeZone? {
  if text.hasSuffix("Z") { return TimeZone(identifier: "UTC") }
  let suffix = String(text.suffix(6))
  let sign = suffix.hasPrefix("-") ? -1 : 1
  let parts = suffix.dropFirst().split(separator: ":").compactMap { Int($0) }
  guard parts.count == 2 else { return nil }
  return TimeZone(secondsFromGMT: sign * (parts[0] * 3600 + parts[1] * 60))
}

func zone(_ params: Params) throws -> TimeZone? {
  guard let name = try params.string("timeZone"), !name.isEmpty else { return nil }
  guard let zone = TimeZone(identifier: name) else { throw Failure.badInput("timeZone is not an IANA time zone: \(name).") }
  return zone
}

func instant(_ text: String, key: String) throws -> Date {
  switch try parseWhen(text, key: key) {
  case .instant(let date, _): return date
  case .day(let components): return Calendar.current.date(from: dayOnly(components))!
  }
}

func dayOnly(_ components: DateComponents) -> DateComponents {
  DateComponents(year: components.year, month: components.month, day: components.day)
}

func iso(_ date: Date?, in zone: TimeZone? = nil) -> Any {
  guard let date else { return NSNull() }
  let formatter = ISO8601DateFormatter()
  formatter.formatOptions = [.withInternetDateTime]
  formatter.timeZone = zone ?? TimeZone.current
  return formatter.string(from: date)
}

func isoDay(_ components: DateComponents) -> String {
  String(format: "%04d-%02d-%02d", components.year ?? 0, components.month ?? 0, components.day ?? 0)
}

// MARK: Alarms and recurrence

func parseAlarms(_ text: String) throws -> [EKAlarm] {
  try text.split(separator: ",").map { part in
    let trimmed = part.trimmingCharacters(in: .whitespaces)
    guard let minutes = Int(trimmed) else {
      throw Failure.badInput("alarms must be whole minutes relative to the start, such as -15,-60.")
    }
    return EKAlarm(relativeOffset: TimeInterval(minutes * 60))
  }
}

func alarmsText(_ alarms: [EKAlarm]?) -> Any {
  let minutes = (alarms ?? []).filter { $0.absoluteDate == nil }.map { String(Int($0.relativeOffset / 60)) }
  return minutes.isEmpty ? NSNull() : minutes.joined(separator: ",")
}

let weekdays: [String: EKWeekday] = [
  "SU": .sunday, "MO": .monday, "TU": .tuesday, "WE": .wednesday, "TH": .thursday, "FR": .friday,
  "SA": .saturday,
]

// A subset of RFC 5545: FREQ, INTERVAL, BYDAY, BYMONTHDAY, COUNT and UNTIL.
func parseRecurrence(_ text: String) throws -> EKRecurrenceRule {
  var parts: [String: String] = [:]
  for pair in text.replacingOccurrences(of: "RRULE:", with: "").split(separator: ";") {
    let kv = pair.split(separator: "=", maxSplits: 1).map(String.init)
    guard kv.count == 2 else { throw Failure.badInput("recurrence part \(pair) is not KEY=VALUE.") }
    parts[kv[0].uppercased()] = kv[1].uppercased()
  }
  let allowed: Set = ["FREQ", "INTERVAL", "BYDAY", "BYMONTHDAY", "COUNT", "UNTIL"]
  if let unknown = parts.keys.first(where: { !allowed.contains($0) }) {
    throw Failure.badInput("recurrence does not support \(unknown); use FREQ, INTERVAL, BYDAY, BYMONTHDAY, COUNT and UNTIL.")
  }
  let frequencies: [String: EKRecurrenceFrequency] = [
    "DAILY": .daily, "WEEKLY": .weekly, "MONTHLY": .monthly, "YEARLY": .yearly,
  ]
  guard let freq = parts["FREQ"].flatMap({ frequencies[$0] }) else {
    throw Failure.badInput("recurrence needs FREQ=DAILY, WEEKLY, MONTHLY or YEARLY.")
  }
  let interval = try parts["INTERVAL"].map { value -> Int in
    guard let n = Int(value), n > 0 else { throw Failure.badInput("recurrence INTERVAL must be a positive number.") }
    return n
  } ?? 1
  let days = try parts["BYDAY"].map { value in
    try value.split(separator: ",").map { token -> EKRecurrenceDayOfWeek in
      let code = String(token.suffix(2))
      let ordinal = token.dropLast(2)
      guard let day = weekdays[code] else { throw Failure.badInput("recurrence BYDAY has an unknown day: \(token).") }
      if ordinal.isEmpty { return EKRecurrenceDayOfWeek(day) }
      guard let week = Int(ordinal), week != 0, abs(week) <= 53 else {
        throw Failure.badInput("recurrence BYDAY has an unknown week: \(token).")
      }
      return EKRecurrenceDayOfWeek(day, weekNumber: week)
    }
  }
  let monthDays = try parts["BYMONTHDAY"].map { value in
    try value.split(separator: ",").map { token -> NSNumber in
      guard let n = Int(token), n != 0, abs(n) <= 31 else {
        throw Failure.badInput("recurrence BYMONTHDAY must be days from -31 to 31.")
      }
      return NSNumber(value: n)
    }
  }
  if parts["COUNT"] != nil && parts["UNTIL"] != nil {
    throw Failure.badInput("recurrence takes COUNT or UNTIL, not both.")
  }
  var end: EKRecurrenceEnd?
  if let count = parts["COUNT"] {
    guard let n = Int(count), n > 0 else { throw Failure.badInput("recurrence COUNT must be a positive number.") }
    end = EKRecurrenceEnd(occurrenceCount: n)
  } else if let until = parts["UNTIL"] {
    end = EKRecurrenceEnd(end: try untilDate(until))
  }
  return EKRecurrenceRule(
    recurrenceWith: freq, interval: interval, daysOfTheWeek: days, daysOfTheMonth: monthDays,
    monthsOfTheYear: nil, weeksOfTheYear: nil, daysOfTheYear: nil, setPositions: nil, end: end)
}

// UNTIL as RFC 5545 writes it (20261231 or 20261231T235959Z) or as ISO 8601.
func untilDate(_ text: String) throws -> Date {
  let basic = DateFormatter()
  basic.locale = Locale(identifier: "en_US_POSIX")
  basic.timeZone = TimeZone(identifier: "UTC")
  for format in ["yyyyMMdd'T'HHmmss'Z'", "yyyyMMdd"] {
    basic.dateFormat = format
    if let date = basic.date(from: text) { return date }
  }
  return try instant(text, key: "recurrence UNTIL")
}

func recurrenceText(_ rules: [EKRecurrenceRule]?) -> Any {
  guard let rule = rules?.first else { return NSNull() }
  let names: [EKRecurrenceFrequency: String] = [.daily: "DAILY", .weekly: "WEEKLY", .monthly: "MONTHLY", .yearly: "YEARLY"]
  var parts = ["FREQ=\(names[rule.frequency] ?? "DAILY")"]
  if rule.interval != 1 { parts.append("INTERVAL=\(rule.interval)") }
  if let days = rule.daysOfTheWeek, !days.isEmpty {
    let codes = Dictionary(uniqueKeysWithValues: weekdays.map { ($1, $0) })
    parts.append("BYDAY=" + days.map { ($0.weekNumber != 0 ? String($0.weekNumber) : "") + (codes[$0.dayOfTheWeek] ?? "") }.joined(separator: ","))
  }
  if let monthDays = rule.daysOfTheMonth, !monthDays.isEmpty {
    parts.append("BYMONTHDAY=" + monthDays.map { $0.stringValue }.joined(separator: ","))
  }
  if let end = rule.recurrenceEnd {
    if let date = end.endDate {
      let basic = DateFormatter()
      basic.locale = Locale(identifier: "en_US_POSIX")
      basic.timeZone = TimeZone(identifier: "UTC")
      basic.dateFormat = "yyyyMMdd'T'HHmmss'Z'"
      parts.append("UNTIL=\(basic.string(from: date))")
    } else {
      parts.append("COUNT=\(end.occurrenceCount)")
    }
  }
  return parts.joined(separator: ";")
}

// MARK: Access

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

func requireAccess(_ type: EKEntityType) throws {
  let what = type == .event ? "Calendar" : "Reminders"
  switch EKEventStore.authorizationStatus(for: type) {
  case .fullAccess: return
  case .notDetermined:
    throw Failure.notDetermined("Argo has not been given access to \(what). Ask the person to run Connect in Argo on this Mac.")
  case .writeOnly:
    throw Failure.writeOnly("Argo can only add to \(what). Ask the person to give Argo full access in System Settings › Privacy & Security › \(what).")
  case .denied, .restricted:
    throw Failure.denied("Argo is not allowed to use \(what). Ask the person to allow Argo in System Settings › Privacy & Security › \(what), with the Argo app open.")
  @unknown default:
    throw Failure.denied("Argo is not allowed to use \(what).")
  }
}

// The person may be away from the Mac, so an unanswered prompt gives up well inside the Operation limit.
let promptLimit = 15

func request(_ type: EKEntityType) -> String {
  if EKEventStore.authorizationStatus(for: type) != .notDetermined {
    return statusName(EKEventStore.authorizationStatus(for: type))
  }
  let done = DispatchSemaphore(value: 0)
  let ask = type == .event ? store.requestFullAccessToEvents : store.requestFullAccessToReminders
  ask { _, _ in done.signal() }
  if done.wait(timeout: .now() + .seconds(promptLimit)) == .timedOut { return "unanswered" }
  return statusName(EKEventStore.authorizationStatus(for: type))
}

func access() -> [String: Any] {
  [
    "events": statusName(EKEventStore.authorizationStatus(for: .event)),
    "reminders": statusName(EKEventStore.authorizationStatus(for: .reminder)),
  ]
}

// MARK: Calendars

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

func calendarJSON(_ calendar: EKCalendar, isDefault: Bool) -> [String: Any] {
  var colour = NSNull() as Any
  if let rgb = calendar.cgColor.converted(to: CGColorSpace(name: CGColorSpace.sRGB)!, intent: .defaultIntent, options: nil),
    let c = rgb.components, c.count >= 3
  {
    colour = String(format: "#%02X%02X%02X", Int(c[0] * 255), Int(c[1] * 255), Int(c[2] * 255))
  }
  return [
    "id": calendar.calendarIdentifier, "title": calendar.title, "account": calendar.source?.title ?? NSNull(),
    "accountType": accountType(calendar.source), "writable": calendar.allowsContentModifications,
    "isDefault": isDefault, "colour": colour,
  ]
}

func calendar(_ id: String, _ type: EKEntityType) throws -> EKCalendar {
  guard let calendar = store.calendar(withIdentifier: id), calendar.allowedEntityTypes.contains(type == .event ? .event : .reminder) else {
    throw Failure.notFound("No \(type == .event ? "calendar" : "reminders list") has id \(id).")
  }
  return calendar
}

func writable(_ calendar: EKCalendar) throws -> EKCalendar {
  guard calendar.allowsContentModifications else { throw Failure.readOnly("\(calendar.title) cannot be changed.") }
  return calendar
}

func calendars(_ ids: String?, _ type: EKEntityType) throws -> [EKCalendar]? {
  guard let ids, !ids.isEmpty else { return nil }
  return try ids.split(separator: ",").map { try calendar($0.trimmingCharacters(in: .whitespaces), type) }
}

func matches(_ search: String?, _ fields: String?...) -> Bool {
  guard let search, !search.isEmpty else { return true }
  return fields.contains { $0?.localizedCaseInsensitiveContains(search) ?? false }
}

// MARK: Reminders

func reminderJSON(_ r: EKReminder) -> [String: Any] {
  let due = r.dueDateComponents
  let allDay = due != nil && due?.hour == nil
  var dueText: Any = NSNull()
  if let due {
    if allDay {
      dueText = isoDay(due)
    } else if let date = Calendar.current.date(from: due) {
      dueText = iso(date, in: due.timeZone)
    }
  }
  let priorities: [Int: String] = [0: "none", 1: "high", 5: "medium", 9: "low"]
  let priority = priorities[r.priority] ?? (r.priority < 5 ? "high" : r.priority == 5 ? "medium" : "low")
  return [
    "id": r.calendarItemIdentifier, "externalId": r.calendarItemExternalIdentifier ?? NSNull(),
    "listId": r.calendar?.calendarIdentifier ?? NSNull(), "title": r.title ?? "", "notes": r.notes ?? NSNull(),
    "due": dueText, "dueAllDay": allDay, "priority": priority, "completed": r.isCompleted,
    "completedAt": iso(r.completionDate), "alarms": alarmsText(r.alarms), "recurrence": recurrenceText(r.recurrenceRules),
    "url": r.url?.absoluteString ?? NSNull(),
  ]
}

func reminder(_ id: String) throws -> EKReminder {
  guard let r = store.calendarItem(withIdentifier: id) as? EKReminder else { throw Failure.notFound("No reminder has id \(id).") }
  return r
}

func fetchReminders(_ lists: [EKCalendar]?) throws -> [EKReminder] {
  let done = DispatchSemaphore(value: 0)
  var found: [EKReminder] = []
  store.fetchReminders(matching: store.predicateForReminders(in: lists)) { reminders in
    found = reminders ?? []
    done.signal()
  }
  if done.wait(timeout: .now() + .seconds(20)) == .timedOut { throw Failure.failed("Reminders did not answer in time.") }
  return found
}

let priorityValues: [String: Int] = ["none": 0, "high": 1, "medium": 5, "low": 9]

// The fields create and update share; on update an empty string clears a field.
func applyReminder(_ r: EKReminder, _ p: Params, creating: Bool) throws {
  if let title = try p.string("title") {
    guard !title.isEmpty else { throw Failure.badInput("title cannot be empty.") }
    r.title = title
  }
  if let notes = try p.string("notes") { r.notes = notes.isEmpty ? nil : notes }
  if let url = try p.string("url") {
    if url.isEmpty { r.url = nil } else {
      guard let parsed = URL(string: url), parsed.scheme != nil else { throw Failure.badInput("url is not a URL.") }
      r.url = parsed
    }
  }
  if let listId = try p.string("listId"), !listId.isEmpty { r.calendar = try writable(calendar(listId, .reminder)) }
  if let due = try p.string("due") {
    if due.isEmpty {
      r.dueDateComponents = nil
    } else {
      switch try parseWhen(due, key: "due") {
      case .day(let components):
        r.dueDateComponents = dayOnly(components)
      case .instant(let date, let offset):
        let zone = try zone(p) ?? offset
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = zone
        var components = cal.dateComponents([.year, .month, .day, .hour, .minute, .second], from: date)
        components.timeZone = zone
        r.dueDateComponents = components
      }
    }
  }
  if let priority = try p.string("priority") {
    guard let value = priorityValues[priority.isEmpty ? "none" : priority] else {
      throw Failure.badInput("priority must be none, high, medium or low.")
    }
    r.priority = value
  }
  if let alarms = try p.string("alarms") {
    r.alarms = alarms.isEmpty ? nil : try parseAlarms(alarms)
  }
  if let recurrence = try p.string("recurrence") {
    if recurrence.isEmpty {
      r.recurrenceRules = nil
    } else {
      let rule = try parseRecurrence(recurrence)
      guard r.dueDateComponents != nil else { throw Failure.badInput("A repeating reminder needs a due date.") }
      r.recurrenceRules = [rule]
    }
  }
}

func saveReminder(_ r: EKReminder) throws {
  do { try store.save(r, commit: true) } catch { throw Failure.failed("Reminders refused the change: \(error.localizedDescription)") }
}

// MARK: Events

func eventJSON(_ e: EKEvent) -> [String: Any] {
  let zone = e.timeZone
  let day = { (date: Date) -> String in
    isoDay(Calendar.current.dateComponents([.year, .month, .day], from: date))
  }
  return [
    "id": e.calendarItemIdentifier, "externalId": e.calendarItemExternalIdentifier ?? NSNull(),
    "occurrenceStart": iso(e.occurrenceDate ?? e.startDate, in: zone), "calendarId": e.calendar?.calendarIdentifier ?? NSNull(),
    "title": e.title ?? "", "start": e.isAllDay ? day(e.startDate) : iso(e.startDate, in: zone),
    "end": e.isAllDay ? day(e.endDate) : iso(e.endDate, in: zone), "allDay": e.isAllDay,
    "timeZone": zone?.identifier ?? NSNull(), "location": e.location ?? NSNull(), "notes": e.notes ?? NSNull(),
    "url": e.url?.absoluteString ?? NSNull(), "alarms": alarmsText(e.alarms), "recurrence": recurrenceText(e.recurrenceRules),
    "isRecurring": e.hasRecurrenceRules || e.isDetached, "hasAttendees": e.hasAttendees,
  ]
}

let fourYears: TimeInterval = 4 * 365 * 24 * 3600

// The one occurrence an id and start name: `event(withIdentifier:)` finds only a series' first.
func event(_ p: Params) throws -> EKEvent {
  let id = try p.required("id")
  guard let first = store.calendarItem(withIdentifier: id) as? EKEvent else { throw Failure.notFound("No event has id \(id).") }
  guard let startText = try p.string("occurrenceStart"), !startText.isEmpty else {
    if first.hasRecurrenceRules { throw Failure.badInput("This event repeats: give occurrenceStart, from listEvents, to name one occurrence.") }
    return first
  }
  let start = try instant(startText, key: "occurrenceStart")
  let window = store.predicateForEvents(
    withStart: start.addingTimeInterval(-36 * 3600), end: start.addingTimeInterval(36 * 3600), calendars: first.calendar.map { [$0] })
  let occurrences = store.events(matching: window).filter { $0.calendarItemIdentifier == id }
  let same = { (a: Date?, b: Date) in a.map { abs($0.timeIntervalSince(b)) < 1 } ?? false }
  guard let found = occurrences.first(where: { same($0.occurrenceDate, start) }) ?? occurrences.first(where: { same($0.startDate, start) })
  else { throw Failure.notFound("Event \(id) has no occurrence starting at \(startText).") }
  return found
}

func span(_ p: Params, for e: EKEvent) throws -> EKSpan {
  switch try p.string("span") ?? "this" {
  case "this": return .thisEvent
  case "future": return e.hasRecurrenceRules || e.isDetached ? .futureEvents : .thisEvent
  default: throw Failure.badInput("span must be this or future.")
  }
}

func applyEvent(_ e: EKEvent, _ p: Params) throws {
  if let title = try p.string("title") {
    guard !title.isEmpty else { throw Failure.badInput("title cannot be empty.") }
    e.title = title
  }
  for (key, set) in [
    ("location", { (v: String?) in e.location = v }), ("notes", { (v: String?) in e.notes = v }),
  ] as [(String, (String?) -> Void)] {
    if let value = try p.string(key) { set(value.isEmpty ? nil : value) }
  }
  if let url = try p.string("url") {
    if url.isEmpty { e.url = nil } else {
      guard let parsed = URL(string: url), parsed.scheme != nil else { throw Failure.badInput("url is not a URL.") }
      e.url = parsed
    }
  }
  if let calendarId = try p.string("calendarId"), !calendarId.isEmpty { e.calendar = try writable(calendar(calendarId, .event)) }
  try applyTimes(e, p)
  if let alarms = try p.string("alarms") { e.alarms = alarms.isEmpty ? nil : try parseAlarms(alarms) }
  if let recurrence = try p.string("recurrence") {
    e.recurrenceRules = recurrence.isEmpty ? nil : [try parseRecurrence(recurrence)]
  }
}

// A date-only start makes an all-day event; a date-only end is its last day.
func applyTimes(_ e: EKEvent, _ p: Params) throws {
  let zone = try zone(p)
  let startText = try p.string("start")
  let endText = try p.string("end")
  let allDay = try p.bool("allDay")
  guard startText != nil || endText != nil || allDay != nil || zone != nil else { return }
  let start = try startText.map { try parseWhen($0, key: "start") }
  let end = try endText.map { try parseWhen($0, key: "end") }
  var isDay = allDay ?? e.isAllDay
  if case .day = start { isDay = allDay ?? true }
  let cal = Calendar.current
  let dayStart = { (w: When) -> Date in
    switch w {
    case .day(let c): return cal.date(from: dayOnly(c))!
    case .instant(let d, _): return cal.startOfDay(for: d)
    }
  }
  if isDay {
    e.isAllDay = true
    e.timeZone = nil
    if let start { e.startDate = dayStart(start) }
    if let end { e.endDate = dayStart(end) } else if start != nil { e.endDate = e.startDate }
  } else {
    if let start {
      guard case .instant(let date, let offset) = start else { throw Failure.badInput("start needs a time unless allDay is true.") }
      e.isAllDay = false
      e.startDate = date
      e.timeZone = zone ?? offset
    }
    if let end {
      guard case .instant(let date, _) = end else { throw Failure.badInput("end needs a time unless allDay is true.") }
      e.endDate = date
    }
    if let zone { e.timeZone = zone }
  }
  if let s = e.startDate, let en = e.endDate, en < s { throw Failure.badInput("end is before start.") }
}

func saveEvent(_ e: EKEvent, span: EKSpan) throws {
  do { try store.save(e, span: span, commit: true) } catch { throw Failure.failed("Calendar refused the change: \(error.localizedDescription)") }
}

// MARK: Verbs

// Every value a write takes is checked before access, so a wrong input is named even where access is missing.
func checkInput(_ p: Params) throws {
  for key in ["due", "start", "end", "occurrenceStart", "dueFrom", "dueTo", "from", "to"] {
    if let text = try p.string(key), !text.isEmpty { _ = try parseWhen(text, key: key) }
  }
  if let alarms = try p.string("alarms"), !alarms.isEmpty { _ = try parseAlarms(alarms) }
  if let recurrence = try p.string("recurrence"), !recurrence.isEmpty { _ = try parseRecurrence(recurrence) }
  if let priority = try p.string("priority"), !priority.isEmpty, priorityValues[priority] == nil {
    throw Failure.badInput("priority must be none, high, medium or low.")
  }
  if let span = try p.string("span"), !["this", "future"].contains(span) { throw Failure.badInput("span must be this or future.") }
  if let url = try p.string("url"), !url.isEmpty, URL(string: url)?.scheme == nil { throw Failure.badInput("url is not a URL.") }
  _ = try zone(p)
  _ = try p.bool("allDay")
  _ = try p.bool("completed")
}

func run(_ verb: String, _ p: Params) throws -> Any {
  try checkInput(p)
  switch verb {
  case "access.status":
    return access()
  case "access.request":
    return ["events": request(.event), "reminders": request(.reminder)]

  case "reminders.lists":
    try requireAccess(.reminder)
    let fallback = store.defaultCalendarForNewReminders()?.calendarIdentifier
    return store.calendars(for: .reminder).map { calendarJSON($0, isDefault: $0.calendarIdentifier == fallback) }

  case "reminders.list":
    let lists = try calendars(try p.string("listIds"), .reminder)
    let completed = try p.bool("completed") ?? false
    let from = try p.string("dueFrom").flatMap { $0.isEmpty ? nil : try instant($0, key: "dueFrom") }
    let to = try p.string("dueTo").flatMap { $0.isEmpty ? nil : try instant($0, key: "dueTo") }
    let limit = try p.int("limit") ?? 100
    guard limit > 0 else { throw Failure.badInput("limit must be at least 1.") }
    let search = try p.string("search")
    try requireAccess(.reminder)
    let due = { (r: EKReminder) in r.dueDateComponents.flatMap { Calendar.current.date(from: $0) } }
    let found = try fetchReminders(lists).filter { r in
      guard r.isCompleted == completed, matches(search, r.title, r.notes) else { return false }
      if from == nil && to == nil { return true }
      guard let d = due(r) else { return false }
      return (from.map { d >= $0 } ?? true) && (to.map { d <= $0 } ?? true)
    }
    let sorted = found.sorted { a, b in
      switch (due(a), due(b)) {
      case (let x?, let y?): return x < y
      case (.some, nil): return true
      case (nil, .some): return false
      default: return (a.title ?? "") < (b.title ?? "")
      }
    }
    return sorted.prefix(limit).map(reminderJSON)

  case "reminders.create":
    _ = try p.required("title")
    try requireAccess(.reminder)
    let r = EKReminder(eventStore: store)
    guard let list = store.defaultCalendarForNewReminders() ?? store.calendars(for: .reminder).first(where: { $0.allowsContentModifications }) else {
      throw Failure.notFound("There is no reminders list to add to.")
    }
    r.calendar = list
    try applyReminder(r, p, creating: true)
    try saveReminder(r)
    return reminderJSON(r)

  case "reminders.complete":
    let id = try p.required("id")
    let done = try p.bool("completed") ?? true
    try requireAccess(.reminder)
    let r = try reminder(id)
    r.isCompleted = done
    try saveReminder(r)
    return reminderJSON(r)

  case "reminders.update":
    let id = try p.required("id")
    try requireAccess(.reminder)
    let r = try reminder(id)
    _ = try writable(r.calendar)
    try applyReminder(r, p, creating: false)
    try saveReminder(r)
    return reminderJSON(r)

  case "reminders.delete":
    let id = try p.required("id")
    try requireAccess(.reminder)
    let r = try reminder(id)
    let title = r.title ?? ""
    _ = try writable(r.calendar)
    do { try store.remove(r, commit: true) } catch { throw Failure.failed("Reminders refused to delete it: \(error.localizedDescription)") }
    return ["deleted": true, "title": title]

  case "calendar.calendars":
    try requireAccess(.event)
    let fallback = store.defaultCalendarForNewEvents?.calendarIdentifier
    return store.calendars(for: .event).map { calendarJSON($0, isDefault: $0.calendarIdentifier == fallback) }

  case "calendar.events":
    let from = try instant(try p.required("from"), key: "from")
    let to = try instant(try p.required("to"), key: "to")
    guard to > from else { throw Failure.badInput("to must be after from.") }
    guard to.timeIntervalSince(from) <= fourYears else { throw Failure.badInput("from and to can be at most four years apart.") }
    let ids = try p.string("calendarIds")
    let limit = try p.int("limit") ?? 200
    guard limit > 0 else { throw Failure.badInput("limit must be at least 1.") }
    let search = try p.string("search")
    try requireAccess(.event)
    let events = store.events(matching: store.predicateForEvents(withStart: from, end: to, calendars: try calendars(ids, .event)))
      .filter { matches(search, $0.title, $0.location, $0.notes) }
      .sorted { $0.compareStartDate(with: $1) == .orderedAscending }
    return events.prefix(limit).map(eventJSON)

  case "calendar.create":
    _ = try p.required("title")
    _ = try p.required("start")
    if try p.bool("allDay") != true, case .instant = try parseWhen(try p.required("start"), key: "start") {
      _ = try p.required("end")
    }
    try requireAccess(.event)
    let e = EKEvent(eventStore: store)
    guard let fallback = store.defaultCalendarForNewEvents else { throw Failure.notFound("There is no calendar to add to.") }
    e.calendar = fallback
    try applyEvent(e, p)
    _ = try writable(e.calendar)
    try saveEvent(e, span: .thisEvent)
    return eventJSON(e)

  case "calendar.update":
    _ = try p.required("id")
    try requireAccess(.event)
    let e = try event(p)
    _ = try writable(e.calendar)
    let s = try span(p, for: e)
    try applyEvent(e, p)
    try saveEvent(e, span: s)
    return eventJSON(e)

  case "calendar.delete":
    _ = try p.required("id")
    try requireAccess(.event)
    let e = try event(p)
    _ = try writable(e.calendar)
    let s = try span(p, for: e)
    let title = e.title ?? ""
    do { try store.remove(e, span: s, commit: true) } catch { throw Failure.failed("Calendar refused to delete it: \(error.localizedDescription)") }
    return ["deleted": true, "title": title, "span": s == .futureEvents ? "future" : "this"]

  default:
    throw Failure.badInput("Unknown verb \(verb).")
  }
}

let verb = CommandLine.arguments.dropFirst().first ?? ""
do {
  let result = try run(verb, try readParams())
  write(["ok": true, "result": result])
  exit(0)
} catch let failure as Failure {
  write(["ok": false, "error": ["code": failure.code, "message": failure.message]])
  exit(failure.exitCode)
} catch {
  write(["ok": false, "error": ["code": "failed", "message": error.localizedDescription]])
  exit(1)
}
