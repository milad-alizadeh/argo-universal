import EventKit
import Foundation

func parseAlarms(_ text: String) throws -> [EKAlarm] {
  try text.split(separator: ",").map { part in
    guard let minutes = Int(part.trimmingCharacters(in: .whitespaces)) else {
      throw Failure.badInput("alarms must be whole minutes relative to the start, such as -15,-60.")
    }
    return EKAlarm(relativeOffset: TimeInterval(minutes * 60))
  }
}

func alarmsText(_ alarms: [EKAlarm]?) -> Any {
  let minutes = (alarms ?? []).filter { $0.absoluteDate == nil }.map { String(Int($0.relativeOffset / 60)) }
  return minutes.isEmpty ? NSNull() : minutes.joined(separator: ",")
}

private let weekdays: [String: EKWeekday] = [
  "SU": .sunday, "MO": .monday, "TU": .tuesday, "WE": .wednesday, "TH": .thursday, "FR": .friday, "SA": .saturday,
]

private let frequencies: [String: EKRecurrenceFrequency] = [
  "DAILY": .daily, "WEEKLY": .weekly, "MONTHLY": .monthly, "YEARLY": .yearly,
]

private let supportedParts: Set = ["FREQ", "INTERVAL", "BYDAY", "BYMONTHDAY", "COUNT", "UNTIL"]

// RFC 5545's UTC form, as UNTIL is written.
private let utcStamp: DateFormatter = {
  let formatter = DateFormatter()
  formatter.locale = Locale(identifier: "en_US_POSIX")
  formatter.timeZone = TimeZone(identifier: "UTC")
  formatter.dateFormat = "yyyyMMdd'T'HHmmss'Z'"
  return formatter
}()

private func ruleParts(_ text: String) throws -> [String: String] {
  var parts: [String: String] = [:]
  for pair in text.replacingOccurrences(of: "RRULE:", with: "").split(separator: ";") {
    let keyAndValue = pair.split(separator: "=", maxSplits: 1).map(String.init)
    guard keyAndValue.count == 2 else { throw Failure.badInput("recurrence part \(pair) is not KEY=VALUE.") }
    parts[keyAndValue[0].uppercased()] = keyAndValue[1].uppercased()
  }
  if let unknown = parts.keys.sorted().first(where: { !supportedParts.contains($0) }) {
    throw Failure.badInput("recurrence does not support \(unknown); use FREQ, INTERVAL, BYDAY, BYMONTHDAY, COUNT and UNTIL.")
  }
  return parts
}

private func positive(_ value: String?, _ name: String) throws -> Int? {
  guard let value else { return nil }
  guard let number = Int(value), number > 0 else { throw Failure.badInput("recurrence \(name) must be a positive number.") }
  return number
}

private func weekDays(_ value: String) throws -> [EKRecurrenceDayOfWeek] {
  try value.split(separator: ",").map { token in
    guard let day = weekdays[String(token.suffix(2))] else { throw Failure.badInput("recurrence BYDAY has an unknown day: \(token).") }
    let week = token.dropLast(2)
    if week.isEmpty { return EKRecurrenceDayOfWeek(day) }
    guard let number = Int(week), number != 0, abs(number) <= 53 else {
      throw Failure.badInput("recurrence BYDAY has an unknown week: \(token).")
    }
    return EKRecurrenceDayOfWeek(day, weekNumber: number)
  }
}

private func monthDays(_ value: String) throws -> [NSNumber] {
  try value.split(separator: ",").map { token in
    guard let number = Int(token), number != 0, abs(number) <= 31 else {
      throw Failure.badInput("recurrence BYMONTHDAY must be days from -31 to 31.")
    }
    return NSNumber(value: number)
  }
}

// UNTIL is inclusive: a date alone lasts to the end of that day on this Mac.
private func untilDate(_ text: String) throws -> Date {
  if let stamp = utcStamp.date(from: text) { return stamp }
  if text.count == 8, let year = Int(text.prefix(4)), let month = Int(text.dropFirst(4).prefix(2)), let day = Int(text.suffix(2)) {
    return try rangeEnd(String(format: "%04d-%02d-%02d", year, month, day), key: "recurrence UNTIL")
  }
  return try rangeEnd(text, key: "recurrence UNTIL")
}

private func recurrenceEnd(_ parts: [String: String]) throws -> EKRecurrenceEnd? {
  if parts["COUNT"] != nil && parts["UNTIL"] != nil { throw Failure.badInput("recurrence takes COUNT or UNTIL, not both.") }
  if let count = try positive(parts["COUNT"], "COUNT") { return EKRecurrenceEnd(occurrenceCount: count) }
  return try parts["UNTIL"].map { EKRecurrenceEnd(end: try untilDate($0)) }
}

// A subset of RFC 5545: FREQ, INTERVAL, BYDAY, BYMONTHDAY, COUNT and UNTIL.
func parseRecurrence(_ text: String) throws -> EKRecurrenceRule {
  let parts = try ruleParts(text)
  guard let frequency = parts["FREQ"].flatMap({ frequencies[$0] }) else {
    throw Failure.badInput("recurrence needs FREQ=DAILY, WEEKLY, MONTHLY or YEARLY.")
  }
  return EKRecurrenceRule(
    recurrenceWith: frequency, interval: try positive(parts["INTERVAL"], "INTERVAL") ?? 1,
    daysOfTheWeek: try parts["BYDAY"].map(weekDays), daysOfTheMonth: try parts["BYMONTHDAY"].map(monthDays),
    monthsOfTheYear: nil, weeksOfTheYear: nil, daysOfTheYear: nil, setPositions: nil, end: try recurrenceEnd(parts))
}

func recurrenceText(_ rules: [EKRecurrenceRule]?) -> Any {
  guard let rule = rules?.first else { return NSNull() }
  let frequencyNames = Dictionary(uniqueKeysWithValues: frequencies.map { ($1, $0) })
  let dayCodes = Dictionary(uniqueKeysWithValues: weekdays.map { ($1, $0) })
  var parts = ["FREQ=\(frequencyNames[rule.frequency] ?? "DAILY")"]
  if rule.interval != 1 { parts.append("INTERVAL=\(rule.interval)") }
  if let days = rule.daysOfTheWeek, !days.isEmpty {
    let codes = days.map { ($0.weekNumber != 0 ? String($0.weekNumber) : "") + (dayCodes[$0.dayOfTheWeek] ?? "") }
    parts.append("BYDAY=" + codes.joined(separator: ","))
  }
  if let days = rule.daysOfTheMonth, !days.isEmpty {
    parts.append("BYMONTHDAY=" + days.map(\.stringValue).joined(separator: ","))
  }
  if let end = rule.recurrenceEnd {
    parts.append(end.endDate.map { "UNTIL=\(utcStamp.string(from: $0))" } ?? "COUNT=\(end.occurrenceCount)")
  }
  return parts.joined(separator: ";")
}
