import Foundation

// A date with no time is a day: an all-day event's, or a reminder due that day.
enum When {
  case day(DateComponents)
  case instant(Date, offset: TimeZone)
}

private let dayPattern = try! NSRegularExpression(pattern: #"^(\d{4})-(\d{2})-(\d{2})$"#)
private let instantPattern = try! NSRegularExpression(
  pattern: #"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$"#)

private let gregorian = Calendar(identifier: .gregorian)

func parseWhen(_ text: String, key: String) throws -> When {
  let range = NSRange(text.startIndex..., in: text)
  if let match = dayPattern.firstMatch(in: text, range: range) {
    let number = { (group: Int) in Int((text as NSString).substring(with: match.range(at: group)))! }
    var components = DateComponents(year: number(1), month: number(2), day: number(3))
    components.calendar = gregorian
    guard components.isValidDate else { throw Failure.badInput("\(key) is not a real date: \(text).") }
    return .day(dayOnly(components))
  }
  guard instantPattern.firstMatch(in: text, range: range) != nil else {
    throw Failure.badInput(
      "\(key) must be ISO 8601 with an offset, such as 2026-12-15T09:00:00+01:00, or a date such as 2026-12-15.")
  }
  // ISO8601DateFormatter needs seconds; add them when only hours and minutes were given.
  let withSeconds = text.replacingOccurrences(
    of: #"T(\d{2}:\d{2})(Z|[+-])"#, with: "T$1:00$2", options: .regularExpression)
  let formatter = ISO8601DateFormatter()
  formatter.formatOptions = withSeconds.contains(".")
    ? [.withInternetDateTime, .withFractionalSeconds] : [.withInternetDateTime]
  guard let date = formatter.date(from: withSeconds) else { throw Failure.badInput("\(key) is not a real time: \(text).") }
  return .instant(date, offset: offsetZone(withSeconds))
}

private func offsetZone(_ text: String) -> TimeZone {
  if text.hasSuffix("Z") { return TimeZone(identifier: "UTC")! }
  let suffix = text.suffix(6)
  let sign = suffix.hasPrefix("-") ? -1 : 1
  let hoursAndMinutes = suffix.dropFirst().split(separator: ":").compactMap { Int($0) }
  return TimeZone(secondsFromGMT: sign * (hoursAndMinutes[0] * 3600 + hoursAndMinutes[1] * 60))!
}

// The IANA zone a write asked for; nil means the Mac's own.
func requestedZone(_ params: Params) throws -> TimeZone? {
  guard let name = try params.given("timeZone") else { return nil }
  guard let zone = TimeZone(identifier: name) else { throw Failure.badInput("timeZone is not an IANA time zone: \(name).") }
  return zone
}

func dayOnly(_ components: DateComponents) -> DateComponents {
  DateComponents(year: components.year, month: components.month, day: components.day)
}

// The day a time falls on where it was written, so 23:30-08:00 stays on its own day.
func day(of when: When) -> DateComponents {
  switch when {
  case .day(let components): return components
  case .instant(let date, let offset):
    var calendar = gregorian
    calendar.timeZone = offset
    return calendar.dateComponents([.year, .month, .day], from: date)
  }
}

func startOfDay(_ components: DateComponents) -> Date { Calendar.current.date(from: dayOnly(components))! }

// The first instant a range covers.
func rangeStart(_ text: String, key: String) throws -> Date {
  switch try parseWhen(text, key: key) {
  case .instant(let date, _): return date
  case .day(let components): return startOfDay(components)
  }
}

// The last instant a range covers: a date alone includes its whole day.
func rangeEnd(_ text: String, key: String) throws -> Date {
  switch try parseWhen(text, key: key) {
  case .instant(let date, _): return date
  case .day(let components): return Calendar.current.date(byAdding: .day, value: 1, to: startOfDay(components))!.addingTimeInterval(-1)
  }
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
