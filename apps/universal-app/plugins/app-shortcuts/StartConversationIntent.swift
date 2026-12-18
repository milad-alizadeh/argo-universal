import AppIntents
import UIKit
import UniformTypeIdentifiers

// Written by plugins/with-app-shortcuts.mjs at prebuild; the links and request names are filled in from the App's scheme and contracts.

/*
 * Opens Argo on New Session with its own defaults and starts a Conversation there, as pressing the voice button would.
 * It only opens the App and a link: nothing runs in the background, and the microphone starts once Argo is in front.
 * A locked iPhone asks to be unlocked first.
 */
struct StartConversationIntent: AppIntent {
  static let title: LocalizedStringResource = "Start Conversation"
  static let description = IntentDescription(
    "Opens Argo, starts a new Session and starts a Conversation with it."
  )
  static let openAppWhenRun = true
  static let authenticationPolicy: IntentAuthenticationPolicy = .requiresLocalDeviceAuthentication

  @MainActor
  func perform() async throws -> some IntentResult {
    if let link = URL(string: "{{START_CONVERSATION_LINK}}") {
      await UIApplication.shared.open(link)
    }

    return .result()
  }
}

/*
 * Opens Argo on New Session and sends a Prompt, with any files as Attachments, in the named Project or the one this
 * Device last started a Session in. The Prompt is text, so Shortcuts can pass in what an earlier action dictated,
 * wrote or recorded; Argo itself records nothing.
 *
 * The request is left in the App's own Caches and the link carries only its id, so a link from anywhere else can never
 * send a Prompt. Like Start Conversation, it only opens the App: New Session sends the request once the Session can
 * open, and keeps it in the Composer when it cannot. A locked iPhone asks to be unlocked first.
 */
struct StartSessionIntent: AppIntent {
  static let title: LocalizedStringResource = "Start Session"
  static let description = IntentDescription(
    "Opens Argo and starts a Session with a Prompt, and any files as Attachments, in a Project or the one last used."
  )
  static let openAppWhenRun = true
  static let authenticationPolicy: IntentAuthenticationPolicy = .requiresLocalDeviceAuthentication

  @Parameter(
    title: "Prompt",
    description: "What the Session's Agent should do, such as text an earlier action dictated or wrote.",
    inputOptions: String.IntentInputOptions(multiline: true),
    requestValueDialog: "What should the Session do?"
  )
  var prompt: String

  @Parameter(title: "Files", description: "Files sent with the Prompt as Attachments.")
  var files: [IntentFile]?

  @Parameter(
    title: "Project",
    description: "The Project's name. When left out, the Project this iPhone last started a Session in."
  )
  var project: String?

  static var parameterSummary: some ParameterSummary {
    Summary("Start a Session with \(\.$prompt)") {
      \.$files
      \.$project
    }
  }

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    let id = UUID().uuidString
    try SessionRequest.write(id: id, prompt: prompt, project: project, files: files ?? [])

    if let link = URL(string: "{{SESSION_REQUEST_LINK}}" + id) {
      await UIApplication.shared.open(link)
    }

    return .result(dialog: "Starting a Session in Argo.")
  }
}

// The request New Session reads once: `session-request.ts` in the App reads the same shape.
private struct SessionRequest: Encodable {
  struct File: Encodable {
    let name: String
    let mimeType: String?
  }

  let prompt: String
  let project: String?
  let files: [File]

  // Each file sits beside the request under a name of its own, so two files never share one.
  static func write(id: String, prompt: String, project: String?, files: [IntentFile]) throws {
    let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
    let folder = caches
      .appendingPathComponent("{{SESSION_REQUESTS_FOLDER}}", isDirectory: true)
      .appendingPathComponent(id, isDirectory: true)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)

    let written = try files.enumerated().map { index, file in
      let name = "\(index + 1)-\(fileName(file.filename))"
      try file.data.write(to: folder.appendingPathComponent(name), options: .atomic)

      return File(name: name, mimeType: file.type?.preferredMIMEType)
    }

    // The request is written last, so New Session never finds one whose files are still being written.
    let request = SessionRequest(prompt: prompt, project: project, files: written)
    try JSONEncoder().encode(request).write(
      to: folder.appendingPathComponent("{{SESSION_REQUEST_FILE}}"),
      options: .atomic
    )
  }

  // A name that stays inside the request's folder.
  private static func fileName(_ name: String) -> String {
    let safe = name.replacingOccurrences(of: "/", with: "-").replacingOccurrences(of: "\\", with: "-")

    return safe.isEmpty ? "File" : safe
  }
}

// The App Shortcuts the Action button, Shortcuts and Siri offer without any setup.
struct ArgoAppShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: StartConversationIntent(),
      phrases: [
        "Start a Conversation in \(.applicationName)",
        "Talk to \(.applicationName)",
      ],
      shortTitle: "Start Conversation",
      systemImageName: "waveform"
    )
    AppShortcut(
      intent: StartSessionIntent(),
      phrases: [
        "Start a Session in \(.applicationName)",
        "New Session in \(.applicationName)",
      ],
      shortTitle: "Start Session",
      systemImageName: "plus.bubble"
    )
  }
}
