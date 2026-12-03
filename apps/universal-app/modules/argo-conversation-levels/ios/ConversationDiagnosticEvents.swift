import AVFoundation
import Foundation
import Network

/// Observe changes only while the App holds a Conversation peer.
final class ConversationDiagnosticEvents {
  private let monitor = NWPathMonitor()
  private var interruption: NSObjectProtocol?

  init(emit: @escaping ([String: Any]) -> Void) {
    monitor.pathUpdateHandler = { path in
      let status: String
      switch path.status {
      case .satisfied: status = "satisfied"
      case .unsatisfied: status = "unsatisfied"
      case .requiresConnection: status = "requires-connection"
      @unknown default: status = "unknown"
      }
      let interfaces: [(NWInterface.InterfaceType, String)] = [
        (.wifi, "wifi"), (.cellular, "cellular"), (.wiredEthernet, "ethernet"), (.other, "other")
      ]
      let types = interfaces.filter { path.usesInterfaceType($0.0) }.map { $0.1 }
      let state = ([status] + types).joined(separator: ",")
      emit(Self.event("network-path", state))
    }
    monitor.start(queue: DispatchQueue(label: "dev.argo.conversation-network-path"))
    interruption = NotificationCenter.default.addObserver(
      forName: AVAudioSession.interruptionNotification,
      object: nil,
      queue: nil
    ) { notice in
      guard let raw = notice.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
        let type = AVAudioSession.InterruptionType(rawValue: raw)
      else { return }
      if type == .began {
        emit(Self.event("audio-interruption", "began"))
      } else if type == .ended {
        let rawOptions = notice.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0
        let resume = AVAudioSession.InterruptionOptions(rawValue: rawOptions).contains(.shouldResume)
        emit(Self.event("audio-interruption", resume ? "ended,should-resume" : "ended"))
      }
    }
  }

  deinit {
    monitor.cancel()
    if let interruption { NotificationCenter.default.removeObserver(interruption) }
  }

  private static func event(_ kind: String, _ state: String) -> [String: Any] {
    ["kind": kind, "state": state, "at": Int64(Date().timeIntervalSince1970 * 1_000)]
  }
}
