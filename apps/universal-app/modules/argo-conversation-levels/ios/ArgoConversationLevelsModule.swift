import ExpoModulesCore
import ExpoModulesWorklets
import WebRTC

// libwebrtc updates a level about nine times a second, so reading faster returns the same number.
private let readInterval = DispatchTimeInterval.milliseconds(100)

/// Reads a Conversation's levels with no JavaScript thread in the loop: a native timer asks the peer connection for its stats, and a worklet on the UI runtime takes the microphone's and the voice's level.
public final class ArgoConversationLevelsModule: Module {
  private let queue = DispatchQueue(label: "dev.argo.conversation-levels")
  private var timer: DispatchSourceTimer?
  private var poll: LevelPoll?

  public func definition() -> ModuleDefinition {
    Name("ArgoConversationLevels")

    // `peerConnectionId` is the id react-native-webrtc keeps the connection under; `onLevels(input, output)` runs on the UI runtime.
    Function("start") { (peerConnectionId: Int, onLevels: Worklet) in
      guard let runtime = self.appContext?._uiRuntime as? WorkletRuntime else {
        throw UIRuntimeMissingException()
      }
      guard let webRTC: NSObject = self.appContext?.nativeModule(named: "WebRTCModule") else {
        throw WebRTCModuleMissingException()
      }

      let poll = self.pollOf(peer: NSNumber(value: peerConnectionId), in: webRTC) { levels in
        onLevels.schedule(on: runtime, arguments: [levels.input, levels.output])
      }

      self.queue.sync { self.run(poll) }
    }

    Function("stop") {
      self.queue.sync { self.rest() }
    }

    OnDestroy {
      self.queue.sync { self.rest() }
    }
  }

  private func pollOf(
    peer: NSNumber, in webRTC: NSObject, emit: @escaping (ConversationLevels) -> Void
  ) -> LevelPoll {
    LevelPoll(
      read: { [queue] answer in
        ArgoPeerStats.read(for: peer, in: webRTC) { report in
          let stats = report?.statistics.values.map { LevelStat(type: $0.type, values: $0.values) } ?? []

          queue.async { answer(stats) }
        }
      },
      emit: emit)
  }

  // One Conversation's levels at a time: starting another rests the one before it.
  private func run(_ poll: LevelPoll) {
    rest()

    let timer = DispatchSource.makeTimerSource(queue: queue)

    timer.schedule(deadline: .now(), repeating: readInterval)
    timer.setEventHandler { poll.tick() }
    timer.resume()
    self.poll = poll
    self.timer = timer
  }

  private func rest() {
    timer?.cancel()
    timer = nil
    poll?.stop()
    poll = nil
  }
}

internal final class UIRuntimeMissingException: Exception, @unchecked Sendable {
  override var reason: String {
    "The UI worklet runtime is not installed; call `installOnUIRuntime` before starting the levels."
  }
}

internal final class WebRTCModuleMissingException: Exception, @unchecked Sendable {
  override var reason: String {
    "react-native-webrtc's module was not found, so there is no peer connection to read."
  }
}
