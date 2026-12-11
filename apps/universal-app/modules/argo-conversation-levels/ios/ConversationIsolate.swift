import Foundation

/*
 * Local measurement switch for one build. Not a setting, and nothing in the App draws it.
 * Pass `-ArgoConversationIsolate glow,levels,row,drawing,state,all` at launch, or write the same
 * comma list to Documents/conversation-isolate.txt before launch. `drawing` is handled by JavaScript:
 * it leaves this module's level poll running. `all` stops the poll too.
 */
enum ConversationIsolate {
  static let argument: String = {
    var parts = Set<String>()
    let arguments = ProcessInfo.processInfo.arguments

    if let index = arguments.firstIndex(of: "-ArgoConversationIsolate"), index + 1 < arguments.count {
      parts.formUnion(split(arguments[index + 1]))
    }

    if let text = try? String(contentsOf: file("conversation-isolate.txt"), encoding: .utf8) {
      parts.formUnion(split(text))
    }

    return parts.sorted().joined(separator: ",")
  }()

  static func disables(_ part: String) -> Bool {
    let parts = Set(split(argument))

    return parts.contains("all") || parts.contains(part)
  }

  // So a measurement can read back what this process actually applied. A normal launch writes nothing.
  static func publish() {
    guard !argument.isEmpty else { return }

    try? argument.write(to: file("conversation-isolate-active.txt"), atomically: true, encoding: .utf8)
  }

  private static func file(_ name: String) -> URL {
    let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]

    return documents.appendingPathComponent(name)
  }

  private static func split(_ text: String) -> [String] {
    text.split(separator: ",").map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
  }
}
