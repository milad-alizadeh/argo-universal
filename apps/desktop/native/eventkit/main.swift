// argo-eventkit: Apple Reminders and Calendar through EventKit, for the Apple Calendar Plugin (ADR-0082).
//
// One verb per run, `argo-eventkit <verb>`, with the verb's params as one JSON object on stdin. It writes one
// JSON object to stdout: `{"ok":true,"result":…}` or `{"ok":false,"error":{"code":…,"message":…}}`, and exits
// with the code `Failure` gives. Only `access.request` asks macOS for access; every other verb checks it and never
// prompts. It never disclaims responsibility, so macOS asks for and keeps the grant under Argo.app, which started it.

import Foundation

// What each verb must be given, checked with every value's form before access, so a wrong input is named even
// where access is missing.
private let requiredFields: [String: [String]] = [
  "reminders.create": ["title"], "reminders.complete": ["id"], "reminders.update": ["id"], "reminders.delete": ["id"],
  "calendar.events": ["from", "to"], "calendar.create": ["title", "start"], "calendar.update": ["id"],
  "calendar.delete": ["id"],
]

private let verbs: Set = [
  "access.status", "access.request", "reminders.lists", "reminders.list", "reminders.create", "reminders.complete",
  "reminders.update", "reminders.delete", "calendar.calendars", "calendar.events", "calendar.create",
  "calendar.update", "calendar.delete",
]

private let timeFields = ["due", "start", "end", "occurrenceStart", "dueFrom", "dueTo", "from", "to"]

private func checkInput(_ verb: String, _ params: Params) throws {
  for key in requiredFields[verb] ?? [] { _ = try params.required(key) }
  for key in timeFields { if let text = try params.given(key) { _ = try parseWhen(text, key: key) } }
  if let alarms = try params.given("alarms") { _ = try parseAlarms(alarms) }
  if let recurrence = try params.given("recurrence") { _ = try parseRecurrence(recurrence) }
  if let priority = try params.given("priority"), priorityValues[priority] == nil {
    throw Failure.badInput("priority must be none, high, medium or low.")
  }
  if let span = try params.given("span"), !["this", "future"].contains(span) {
    throw Failure.badInput("span must be this or future.")
  }
  if let url = try params.string("url") { _ = try parseURL(url) }
  _ = try requestedZone(params)
  _ = try params.bool("allDay")
  _ = try params.bool("completed")
  if verb == "calendar.events" { _ = try eventRange(params) }
  if verb == "calendar.create", try params.bool("allDay") != true, case .instant = try parseWhen(try params.required("start"), key: "start") {
    _ = try params.required("end")
  }
}

private func run(_ verb: String, _ params: Params) throws -> Any {
  guard verbs.contains(verb) else { throw Failure.badInput("Unknown verb \(verb).") }
  let area = verb.split(separator: ".", maxSplits: 1).map(String.init)
  try checkInput(verb, params)
  switch (area[0], area[1]) {
  case ("access", "status"): return accessStatus()
  case ("access", "request"): return try requestAccess()
  case ("reminders", let action): return try runReminders(action, params)
  case ("calendar", let action): return try runCalendar(action, params)
  default: throw Failure.badInput("Unknown verb \(verb).")
  }
}

let verb = CommandLine.arguments.dropFirst().first ?? ""
do {
  writeAnswer(["ok": true, "result": try run(verb, try readParams())])
  exit(0)
} catch let failure as Failure {
  let (code, status, message) = failure.parts
  writeAnswer(["ok": false, "error": ["code": code, "message": message]])
  exit(status)
} catch {
  writeAnswer(["ok": false, "error": ["code": "failed", "message": error.localizedDescription]])
  exit(1)
}
