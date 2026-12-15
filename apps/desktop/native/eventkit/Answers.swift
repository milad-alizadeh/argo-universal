import Foundation

// Why a verb failed: its code names the case to the Plugin, its message tells the person what to do.
enum Failure: Error {
  case badInput(String)
  case notDetermined(String)
  case denied(String)
  case writeOnly(String)
  case notFound(String)
  case readOnly(String)
  case notAttributed(String)
  case failed(String)

  // The code, the exit status and the message, from one table so they never disagree.
  var parts: (code: String, exit: Int32, message: String) {
    switch self {
    case .failed(let message): return ("failed", 1, message)
    case .badInput(let message): return ("badInput", 2, message)
    case .notDetermined(let message): return ("notDetermined", 3, message)
    case .denied(let message): return ("denied", 4, message)
    case .writeOnly(let message): return ("writeOnly", 5, message)
    case .notFound(let message): return ("notFound", 6, message)
    case .readOnly(let message): return ("readOnly", 7, message)
    case .notAttributed(let message): return ("notAttributed", 8, message)
    }
  }
}

func writeAnswer(_ object: [String: Any]) {
  let data = (try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])) ?? Data("{}".utf8)
  FileHandle.standardOutput.write(data)
  FileHandle.standardOutput.write(Data("\n".utf8))
}

// The verb's params, read from stdin as one JSON object.
struct Params {
  let values: [String: Any]

  func has(_ key: String) -> Bool { values[key] != nil && !(values[key] is NSNull) }

  func string(_ key: String) throws -> String? {
    guard has(key) else { return nil }
    guard let value = values[key] as? String else { throw Failure.badInput("\(key) must be a string.") }
    return value
  }

  // A string that must be given and not empty.
  func required(_ key: String) throws -> String {
    guard let value = try string(key), !value.isEmpty else { throw Failure.badInput("\(key) is required.") }
    return value
  }

  // A string that, when given, is not empty; an empty one means "leave as it is".
  func given(_ key: String) throws -> String? {
    guard let value = try string(key), !value.isEmpty else { return nil }
    return value
  }

  func bool(_ key: String) throws -> Bool? {
    guard has(key) else { return nil }
    guard let value = values[key] as? Bool else { throw Failure.badInput("\(key) must be true or false.") }
    return value
  }

  func int(_ key: String) throws -> Int? {
    guard has(key) else { return nil }
    guard let number = values[key] as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID(),
      number.doubleValue == number.doubleValue.rounded()
    else { throw Failure.badInput("\(key) must be a whole number.") }
    return number.intValue
  }

  func limit(default fallback: Int) throws -> Int {
    let limit = try int("limit") ?? fallback
    guard limit > 0 else { throw Failure.badInput("limit must be at least 1.") }
    return limit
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
