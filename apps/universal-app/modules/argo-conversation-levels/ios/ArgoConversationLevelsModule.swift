import ExpoModulesCore
import ExpoModulesWorklets
import WebRTC
import os

// libwebrtc updates a level about nine times a second, so reading faster returns the same number.
private let readInterval = DispatchTimeInterval.milliseconds(100)

/// Reads a Conversation's levels with no JavaScript thread in the loop: a native timer asks the peer connection for its stats, and a worklet on the UI runtime takes the microphone's and the voice's level.
public final class ArgoConversationLevelsModule: Module {
  private let queue = DispatchQueue(label: "dev.argo.conversation-levels")
  // The peer connection being read and its poll: one Conversation's levels at a time.
  private var reading: (peer: Int, poll: LevelPoll)?
  private let latest = OSAllocatedUnfairLock(initialState: ConversationLevels.silent)

  /// The most recent native reading, or silence while no peer is being read.
  public var latestLevels: (input: Double, output: Double) {
    latest.withLock { ($0.input, $0.output) }
  }

  public func definition() -> ModuleDefinition {
    Name("ArgoConversationLevels")

    // `peerConnectionId` is the id react-native-webrtc keeps the connection under; `onLevels(input, output)` runs on the UI runtime.
    Function("start") { (peerConnectionId: Int, onLevels: Worklet) in
      try self.start(peerConnectionId, onLevels)
    }

    // A stop for a connection that is not the one being read leaves the reading alone.
    Function("stop") { (peerConnectionId: Int) in
      self.queue.sync {
        if self.reading?.peer == peerConnectionId { self.stopReading() }
      }
    }

    OnDestroy {
      self.queue.sync { self.stopReading() }
    }
  }

  private func start(_ peer: Int, _ onLevels: Worklet) throws {
    guard let runtime = appContext?._uiRuntime as? WorkletRuntime else {
      throw UIRuntimeMissingException()
    }
    guard let webRTC: NSObject = appContext?.nativeModule(named: "WebRTCModule") else {
      throw WebRTCModuleMissingException()
    }

    queue.sync {
      self.startReading(peer, in: webRTC) { levels in
        onLevels.schedule(on: runtime, arguments: [levels.input, levels.output])
      }
    }
  }

  // Starting another connection's reading ends the one before it.
  private func startReading(_ peer: Int, in webRTC: NSObject, emit: @escaping (ConversationLevels) -> Void) {
    stopReading()

    let timer = DispatchSource.makeTimerSource(queue: queue)
    let poll = LevelPoll(
      read: { [queue] answer in
        ArgoPeerStats.read(for: NSNumber(value: peer), in: webRTC) { report in
          let stats = report?.statistics.values.map { LevelStat(type: $0.type, values: $0.values) }

          queue.async { answer(stats) }
        }
      },
      emit: { [latest] levels in
        latest.withLock { $0 = levels }
        emit(levels)
      },
      ended: { timer.cancel() })

    timer.schedule(deadline: .now(), repeating: readInterval)
    timer.setEventHandler { poll.tick() }
    timer.resume()
    reading = (peer, poll)
  }

  private func stopReading() {
    reading?.poll.stop()
    reading = nil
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
