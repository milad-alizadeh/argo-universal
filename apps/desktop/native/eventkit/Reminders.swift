import EventKit
import Foundation

private let priorityNames: [Int: String] = [0: "none", 1: "high", 5: "medium", 9: "low"]

let priorityValues: [String: Int] = ["none": 0, "high": 1, "medium": 5, "low": 9]

private func dueText(_ due: DateComponents?) -> Any {
  guard let due else { return NSNull() }
  if due.hour == nil { return isoDay(due) }
  return Calendar.current.date(from: due).map { iso($0, in: due.timeZone) } ?? NSNull()
}

func reminderJSON(_ reminder: EKReminder) -> [String: Any] {
  let priority = priorityNames[reminder.priority] ?? (reminder.priority < 5 ? "high" : reminder.priority == 5 ? "medium" : "low")
  return placeJSON(reminder.calendar).merging([
    "id": reminder.calendarItemIdentifier, "externalId": reminder.calendarItemExternalIdentifier ?? NSNull(),
    "listId": reminder.calendar?.calendarIdentifier ?? NSNull(), "title": reminder.title ?? "",
    "notes": reminder.notes ?? NSNull(), "due": dueText(reminder.dueDateComponents),
    "dueAllDay": reminder.dueDateComponents.map { $0.hour == nil } ?? false, "priority": priority,
    "completed": reminder.isCompleted, "completedAt": iso(reminder.completionDate), "alarms": alarmsText(reminder.alarms),
    "recurrence": recurrenceText(reminder.recurrenceRules), "url": reminder.url?.absoluteString ?? NSNull(),
  ]) { $1 }
}

private func reminder(_ id: String) throws -> EKReminder {
  guard let reminder = store.calendarItem(withIdentifier: id) as? EKReminder else {
    throw Failure.notFound("No reminder has id \(id).")
  }
  return reminder
}

private func fetchReminders(_ lists: [EKCalendar]?) throws -> [EKReminder] {
  let fetched = DispatchSemaphore(value: 0)
  var found: [EKReminder] = []
  store.fetchReminders(matching: store.predicateForReminders(in: lists)) { reminders in
    found = reminders ?? []
    fetched.signal()
  }
  if fetched.wait(timeout: .now() + .seconds(20)) == .timedOut { throw Failure.failed("Reminders did not answer in time.") }
  return found
}

// A due time keeps the zone asked for, else the Mac's, so a repeating reminder keeps its hour across clock changes.
private func dueComponents(_ text: String, _ params: Params) throws -> DateComponents? {
  if text.isEmpty { return nil }
  switch try parseWhen(text, key: "due") {
  case .day(let components): return components
  case .instant(let date, _):
    let zone = try requestedZone(params) ?? TimeZone.current
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = zone
    var components = calendar.dateComponents([.year, .month, .day, .hour, .minute, .second], from: date)
    components.timeZone = zone
    return components
  }
}

// The fields create and update share; on update an empty string clears a field.
private func applyReminder(_ reminder: EKReminder, _ params: Params) throws {
  if let title = try params.string("title") {
    guard !title.isEmpty else { throw Failure.badInput("title cannot be empty.") }
    reminder.title = title
  }
  if let notes = try params.string("notes") { reminder.notes = notes.isEmpty ? nil : notes }
  if let url = try params.string("url") { reminder.url = try parseURL(url) }
  if let listId = try params.given("listId") { reminder.calendar = try writable(calendar(listId, .reminder)) }
  if let due = try params.string("due") { reminder.dueDateComponents = try dueComponents(due, params) }
  if let priority = try params.string("priority") { reminder.priority = priorityValues[priority.isEmpty ? "none" : priority] ?? 0 }
  if let alarms = try params.string("alarms") { reminder.alarms = alarms.isEmpty ? nil : try parseAlarms(alarms) }
  if let recurrence = try params.string("recurrence") {
    reminder.recurrenceRules = recurrence.isEmpty ? nil : [try parseRecurrence(recurrence)]
  }
  if reminder.hasRecurrenceRules && reminder.dueDateComponents == nil {
    throw Failure.badInput("A repeating reminder needs a due date.")
  }
}

private func save(_ reminder: EKReminder) throws -> [String: Any] {
  do { try store.save(reminder, commit: true) } catch {
    throw Failure.failed("Reminders refused the change: \(error.localizedDescription)")
  }
  return reminderJSON(reminder)
}

private func listReminders(_ params: Params) throws -> Any {
  let completed = try params.bool("completed") ?? false
  let from = try params.given("dueFrom").map { try rangeStart($0, key: "dueFrom") }
  let to = try params.given("dueTo").map { try rangeEnd($0, key: "dueTo") }
  let limit = try params.limit(default: 100)
  let search = try params.string("search")
  let lists = try calendars(try params.string("listIds"), .reminder)
  let due = { (reminder: EKReminder) in reminder.dueDateComponents.flatMap { Calendar.current.date(from: $0) } }
  let found = try fetchReminders(lists).filter { reminder in
    guard reminder.isCompleted == completed, matches(search, reminder.title, reminder.notes) else { return false }
    if from == nil && to == nil { return true }
    guard let date = due(reminder) else { return false }
    return (from.map { date >= $0 } ?? true) && (to.map { date <= $0 } ?? true)
  }
  // Soonest due first; undated last, by title.
  let sorted = found.sorted { first, second in
    switch (due(first), due(second)) {
    case (let a?, let b?): return a < b
    case (.some, nil): return true
    case (nil, .some): return false
    default: return (first.title ?? "") < (second.title ?? "")
    }
  }
  return sorted.prefix(limit).map(reminderJSON)
}

private func createReminder(_ params: Params) throws -> Any {
  _ = try params.required("title")
  let reminder = EKReminder(eventStore: store)
  guard let list = store.defaultCalendarForNewReminders() ?? store.calendars(for: .reminder).first(where: \.allowsContentModifications)
  else { throw Failure.notFound("There is no reminders list to add to.") }
  reminder.calendar = list
  try applyReminder(reminder, params)
  return try save(reminder)
}

private func deleteReminder(_ reminder: EKReminder) throws -> Any {
  let title = reminder.title ?? ""
  try writable(reminder.calendar)
  do { try store.remove(reminder, commit: true) } catch {
    throw Failure.failed("Reminders refused to delete it: \(error.localizedDescription)")
  }
  return ["deleted": true, "title": title]
}

// The `reminders.*` verbs, each after checking Reminders access.
func runReminders(_ action: String, _ params: Params) throws -> Any {
  try requireAccess(.reminder)
  switch action {
  case "lists": return listCalendars(.reminder)
  case "list": return try listReminders(params)
  case "create": return try createReminder(params)
  case "complete":
    let reminder = try reminder(try params.required("id"))
    reminder.isCompleted = try params.bool("completed") ?? true
    return try save(reminder)
  case "update":
    let reminder = try reminder(try params.required("id"))
    try writable(reminder.calendar)
    try applyReminder(reminder, params)
    return try save(reminder)
  case "delete": return try deleteReminder(try reminder(try params.required("id")))
  default: throw Failure.badInput("Unknown verb reminders.\(action).")
  }
}
