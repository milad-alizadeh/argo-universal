import EventKit
import Foundation

func eventJSON(_ event: EKEvent) -> [String: Any] {
  let zone = event.timeZone
  let dayText = { (date: Date) in isoDay(Calendar.current.dateComponents([.year, .month, .day], from: date)) }
  return placeJSON(event.calendar).merging([
    "id": event.calendarItemIdentifier, "externalId": event.calendarItemExternalIdentifier ?? NSNull(),
    "occurrenceStart": iso(event.occurrenceDate ?? event.startDate, in: zone),
    "calendarId": event.calendar?.calendarIdentifier ?? NSNull(), "title": event.title ?? "",
    "start": event.isAllDay ? dayText(event.startDate) : iso(event.startDate, in: zone),
    "end": event.isAllDay ? dayText(event.endDate) : iso(event.endDate, in: zone), "allDay": event.isAllDay,
    "timeZone": zone?.identifier ?? NSNull(), "location": event.location ?? NSNull(), "notes": event.notes ?? NSNull(),
    "url": event.url?.absoluteString ?? NSNull(), "alarms": alarmsText(event.alarms),
    "recurrence": recurrenceText(event.recurrenceRules), "isRecurring": event.hasRecurrenceRules || event.isDetached,
    "hasAttendees": event.hasAttendees,
  ]) { $1 }
}

// EventKit cuts a range query at four years.
private let fourYears: TimeInterval = 4 * 365 * 24 * 3600

private let sameInstant = { (date: Date?, other: Date) in date.map { abs($0.timeIntervalSince(other)) < 1 } ?? false }

// The one occurrence an id and start name: `event(withIdentifier:)` finds only a series' first.
private func occurrence(_ params: Params) throws -> EKEvent {
  let id = try params.required("id")
  guard let first = store.calendarItem(withIdentifier: id) as? EKEvent else { throw Failure.notFound("No event has id \(id).") }
  guard let startText = try params.given("occurrenceStart") else {
    if first.hasRecurrenceRules {
      throw Failure.badInput("This event repeats: give occurrenceStart, from listEvents, to name one occurrence.")
    }
    return first
  }
  let start = try rangeStart(startText, key: "occurrenceStart")
  let window = store.predicateForEvents(
    withStart: start.addingTimeInterval(-36 * 3600), end: start.addingTimeInterval(36 * 3600),
    calendars: first.calendar.map { [$0] })
  let candidates = store.events(matching: window).filter { $0.calendarItemIdentifier == id }
  guard let found = candidates.first(where: { sameInstant($0.occurrenceDate, start) })
    ?? candidates.first(where: { sameInstant($0.startDate, start) })
  else { throw Failure.notFound("Event \(id) has no occurrence starting at \(startText).") }
  return found
}

private func span(_ params: Params, for event: EKEvent) throws -> EKSpan {
  guard try params.string("span") == "future" else { return .thisEvent }
  return event.hasRecurrenceRules || event.isDetached ? .futureEvents : .thisEvent
}

// A date-only start makes an all-day event unless allDay says otherwise, and a timed start a timed one.
private func isAllDay(_ start: When?, _ params: Params, _ event: EKEvent) throws -> Bool {
  if let allDay = try params.bool("allDay") { return allDay }
  switch start {
  case .day: return true
  case .instant: return false
  case nil: return event.isAllDay
  }
}

// An all-day event's dates are days; a date-only end is its last day, and it defaults to the start day.
private func applyDays(_ event: EKEvent, start: When?, end: When?) {
  event.isAllDay = true
  event.timeZone = nil
  if let start { event.startDate = startOfDay(day(of: start)) }
  if let end { event.endDate = startOfDay(day(of: end)) } else if start != nil { event.endDate = event.startDate }
}

// A timed event keeps the zone asked for, else the Mac's, so a repeating event keeps its hour across clock changes.
private func applyInstants(_ event: EKEvent, start: When?, end: When?, zone: TimeZone?) throws {
  if case .day = start { throw Failure.badInput("start needs a time unless allDay is true.") }
  if case .day = end { throw Failure.badInput("end needs a time unless allDay is true.") }
  if case .instant(let date, _) = start {
    event.isAllDay = false
    event.startDate = date
    event.timeZone = zone ?? event.timeZone ?? TimeZone.current
  }
  if case .instant(let date, _) = end { event.endDate = date }
  if let zone { event.timeZone = zone }
}

private func applyTimes(_ event: EKEvent, _ params: Params) throws {
  let zone = try requestedZone(params)
  let start = try params.given("start").map { try parseWhen($0, key: "start") }
  let end = try params.given("end").map { try parseWhen($0, key: "end") }
  if try isAllDay(start, params, event) {
    applyDays(event, start: start, end: end)
  } else {
    try applyInstants(event, start: start, end: end, zone: zone)
  }
  if let starts = event.startDate, let ends = event.endDate, ends < starts { throw Failure.badInput("end is before start.") }
}

private func applyEvent(_ event: EKEvent, _ params: Params) throws {
  if let title = try params.string("title") {
    guard !title.isEmpty else { throw Failure.badInput("title cannot be empty.") }
    event.title = title
  }
  if let location = try params.string("location") { event.location = location.isEmpty ? nil : location }
  if let notes = try params.string("notes") { event.notes = notes.isEmpty ? nil : notes }
  if let url = try params.string("url") { event.url = try parseURL(url) }
  if let calendarId = try params.given("calendarId") { event.calendar = try writable(calendar(calendarId, .event)) }
  try applyTimes(event, params)
  if let alarms = try params.string("alarms") { event.alarms = alarms.isEmpty ? nil : try parseAlarms(alarms) }
  if let recurrence = try params.string("recurrence") {
    event.recurrenceRules = recurrence.isEmpty ? nil : [try parseRecurrence(recurrence)]
  }
}

private func save(_ event: EKEvent, span: EKSpan) throws -> [String: Any] {
  do { try store.save(event, span: span, commit: true) } catch {
    throw Failure.failed("Calendar refused the change: \(error.localizedDescription)")
  }
  return eventJSON(event)
}

// The range listEvents reads; a date alone as `to` includes that whole day.
func eventRange(_ params: Params) throws -> (from: Date, to: Date) {
  let from = try rangeStart(try params.required("from"), key: "from")
  let to = try rangeEnd(try params.required("to"), key: "to")
  guard to > from else { throw Failure.badInput("to must be after from.") }
  guard to.timeIntervalSince(from) <= fourYears else { throw Failure.badInput("from and to can be at most four years apart.") }
  return (from, to)
}

private func listEvents(_ params: Params) throws -> Any {
  let (from, to) = try eventRange(params)
  let limit = try params.limit(default: 200)
  let search = try params.string("search")
  let chosen = try calendars(try params.string("calendarIds"), .event)
  let events = store.events(matching: store.predicateForEvents(withStart: from, end: to, calendars: chosen))
    .filter { matches(search, $0.title, $0.location, $0.notes) }
    .sorted { $0.compareStartDate(with: $1) == .orderedAscending }
  return events.prefix(limit).map(eventJSON)
}

private func createEvent(_ params: Params) throws -> Any {
  let event = EKEvent(eventStore: store)
  guard let fallback = store.defaultCalendarForNewEvents else { throw Failure.notFound("There is no calendar to add to.") }
  event.calendar = fallback
  try applyEvent(event, params)
  try writable(event.calendar)
  return try save(event, span: .thisEvent)
}

private func deleteEvent(_ event: EKEvent, span: EKSpan) throws -> Any {
  let title = event.title ?? ""
  do { try store.remove(event, span: span, commit: true) } catch {
    throw Failure.failed("Calendar refused to delete it: \(error.localizedDescription)")
  }
  return ["deleted": true, "title": title, "span": span == .futureEvents ? "future" : "this"]
}

// The `calendar.*` verbs, each after checking Calendar access.
func runCalendar(_ action: String, _ params: Params) throws -> Any {
  try requireAccess(.event)
  switch action {
  case "calendars": return listCalendars(.event)
  case "events": return try listEvents(params)
  case "create": return try createEvent(params)
  case "update", "delete":
    let event = try occurrence(params)
    try writable(event.calendar)
    let chosen = try span(params, for: event)
    if action == "delete" { return try deleteEvent(event, span: chosen) }
    try applyEvent(event, params)
    return try save(event, span: chosen)
  default: throw Failure.badInput("Unknown verb calendar.\(action).")
  }
}
