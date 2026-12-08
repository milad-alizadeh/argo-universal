import AppIntents
import UIKit

// Written by plugins/with-app-shortcuts.mjs at prebuild; the link is filled in from the App's scheme.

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

// The App Shortcut the Action button, Shortcuts and Siri offer without any setup.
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
  }
}
