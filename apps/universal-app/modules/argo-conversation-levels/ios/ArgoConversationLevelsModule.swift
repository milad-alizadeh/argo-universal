import ExpoModulesCore
import ExpoModulesWorklets
import Foundation
import os
import WebRTC

// libwebrtc updates a level about nine times a second, so reading faster returns the same number.
private let readIntervalMilliseconds = 100
private let readInterval = DispatchTimeInterval.milliseconds(readIntervalMilliseconds)
private let benchmarkPeer = -1
private let benchmarkLog = OSLog(subsystem: "dev.argo.voice-glow", category: .pointsOfInterest)

private let benchmarkMode: String? = {
  let arguments = ProcessInfo.processInfo.arguments
  guard let flag = arguments.firstIndex(of: "-ArgoVoiceGlowBenchmark"), flag + 1 < arguments.count else { return nil }
  let mode = arguments[flag + 1]
  return ["resting", "silent", "speaking"].contains(mode) ? mode : nil
}()

/// Reads a Conversation's levels with no JavaScript thread in the loop: a native timer asks the peer connection for its stats, and a worklet on the UI runtime takes the microphone's and the voice's level.
public final class ArgoConversationLevelsModule: Module {
  private let queue = DispatchQueue(label: "dev.argo.conversation-levels")
  // The peer connection being read and its poll: one Conversation's levels at a time.
  private var reading: (peer: Int, stop: () -> Void)?

  private let latest = OSAllocatedUnfairLock(initialState: ConversationLevels.silent)

  /// The most recent native reading, or silence while the source is stopped.
  public var latestLevels: (input: Double, output: Double) {
    latest.withLock { ($0.input, $0.output) }
  }

  public func definition() -> ModuleDefinition {
    Name("ArgoConversationLevels")

    Function("benchmarkMode") { benchmarkMode }

    Function("benchmarkColdMount") {
      benchmarkMode != nil && ProcessInfo.processInfo.arguments.contains("-ArgoVoiceGlowColdMount")
    }

    Function("benchmarkMountRequested") {
      os_signpost(.event, log: benchmarkLog, name: "ArgoVoiceGlowMount")
    }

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
    let emit: (ConversationLevels) -> Void = { [latest] levels in
      latest.withLock { $0 = levels }
      onLevels.schedule(on: runtime, arguments: [levels.input, levels.output])
    }
    if peer == benchmarkPeer {
      if let mode = benchmarkMode, mode != "resting" {
        queue.sync { self.startBenchmark(speaking: mode == "speaking", emit: emit) }
      }
      return
    }
    guard let webRTC: NSObject = appContext?.nativeModule(named: "WebRTCModule") else {
      throw WebRTCModuleMissingException()
    }
    queue.sync { self.startReading(peer, in: webRTC, emit: emit) }
  }

  private func startBenchmark(speaking: Bool, emit: @escaping (ConversationLevels) -> Void) {
    stopReading()
    let timer = DispatchSource.makeTimerSource(queue: queue)
    let start = DispatchTime.now()
    var previousStep: UInt64?
    timer.schedule(deadline: start, repeating: readInterval)
    timer.setEventHandler {
      let step = (DispatchTime.now().uptimeNanoseconds - start.uptimeNanoseconds) / (UInt64(readIntervalMilliseconds) * 1_000_000)
      guard step != previousStep else { return }
      previousStep = step
      let time = Double(step) * Double(readIntervalMilliseconds) / 1000
      emit(LevelCore.benchmarkLevels(speaking: speaking, time: time))
    }
    reading = (benchmarkPeer, {
      timer.cancel()
      emit(.silent)
    })
    timer.resume()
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
      emit: emit,
      ended: { timer.cancel() })

    timer.schedule(deadline: .now(), repeating: readInterval)
    timer.setEventHandler { poll.tick() }
    timer.resume()
    reading = (peer, poll.stop)
  }

  private func stopReading() {
    reading?.stop()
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
