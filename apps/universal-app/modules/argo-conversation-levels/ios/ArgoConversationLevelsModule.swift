import AVFoundation
import ExpoModulesCore
import ExpoModulesWorklets
import Foundation
import os
import UIKit
import WebRTC

// Reading ~6.7 times a second keeps VoiceGlow smooth under its envelope smoothing while cutting libwebrtc stats snapshots by a third.
private let readIntervalMilliseconds = 150
private let readInterval = DispatchTimeInterval.milliseconds(readIntervalMilliseconds)
private let benchmarkPeer = -1
private let benchmarkLog = OSLog(subsystem: "dev.argo.voice-glow", category: .pointsOfInterest)

private let benchmarkMode: String? = {
  let arguments = ProcessInfo.processInfo.arguments
  guard let flag = arguments.firstIndex(of: "-ArgoVoiceGlowBenchmark"), flag + 1 < arguments.count else { return nil }
  let mode = arguments[flag + 1]
  return ["resting", "silent", "speaking"].contains(mode) ? mode : nil
}()

/// Reads a Conversation's levels from the native peer connection for VoiceGlow.
public final class ArgoConversationLevelsModule: Module {
  private let queue = DispatchQueue(label: "dev.argo.conversation-levels")
  // The peer connection being read and its poll: one Conversation's levels at a time.
  private var reading: (peer: Int, stop: () -> Void)?
  private var diagnosticEvents: ConversationDiagnosticEvents?
  private var routeObserver: NSObjectProtocol?
  // The Live Activity's wave follows the call outside the App, so while one is shown the reads go on in the background. Read on `queue`.
  private var readsInBackground = false

  // The voice's volume is what the person chose for the voice, which libwebrtc folds into the voice's level.
  private let latest = OSAllocatedUnfairLock(
    initialState: (levels: ConversationLevels.silent, muted: false, voiceVolume: 1.0))

  /// The most recent native reading, or silence while the source is stopped.
  public var latestLevels: (input: Double, output: Double) {
    latest.withLock { Self.heard($0.levels, muted: $0.muted, voiceVolume: $0.voiceVolume) }
  }

  private static func heard(_ levels: ConversationLevels, muted: Bool, voiceVolume: Double) -> (input: Double, output: Double) {
    (muted ? 0 : levels.input, LevelCore.voiceBeforeVolume(levels.output, volume: voiceVolume))
  }

  public func definition() -> ModuleDefinition {
    Name("ArgoConversationLevels")

    Events("conversationDiagnostic")
    Function("supportsDiagnostics") { true }
    OnStartObserving("conversationDiagnostic") {
      self.diagnosticEvents = ConversationDiagnosticEvents { [weak self] event in
        self?.sendEvent("conversationDiagnostic", event)
      }
    }
    OnStopObserving("conversationDiagnostic") { self.diagnosticEvents = nil }

    // iOS mutes haptics while the audio session records, which a call does the whole time it runs. Off by default.
    Function("allowHapticsDuringRecording") {
      _ = try? AVAudioSession.sharedInstance().setAllowHapticsAndSystemSoundsDuringRecording(true)
    }

    // After an iOS audio session interruption ends, AVAudioSession stays inactive until explicitly reactivated.
    Function("reactivateAudioSession") {
      let session = AVAudioSession.sharedInstance()
      _ = try? session.setActive(true)
      _ = try? session.setAllowHapticsAndSystemSoundsDuringRecording(true)
    }

    // Release full-duplex playAndRecord hardware when a Conversation ends so AVAudioSession and WebRTC do not keep audio DSP awake outside calls.
    Function("deactivateAudioSession") {
      let session = AVAudioSession.sharedInstance()
      RTCAudioSession.sharedInstance().audioSessionDidDeactivate(session)
      _ = try? session.setCategory(.ambient, mode: .default, options: [.mixWithOthers])
      _ = try? session.setActive(false, options: .notifyOthersOnDeactivation)
    }

    // Configures WebRTC and AVAudioSession for loudspeaker playback (when no headphones are connected) and haptics.
    Function("configureConversationAudioSession") {
      self.configureAudioSession()
    }

    Function("benchmarkMode") { benchmarkMode }

    Function("benchmarkColdMount") {
      benchmarkMode != nil && ProcessInfo.processInfo.arguments.contains("-ArgoVoiceGlowColdMount")
    }

    Function("benchmarkMountRequested") {
      os_signpost(.event, log: benchmarkLog, name: "ArgoVoiceGlowMount")
    }

    // The local measurement list, empty on a normal launch. JavaScript reads it once and the file records it.
    Function("isolation") {
      ConversationIsolate.publish()
      return ConversationIsolate.argument
    }

    // `peerConnectionId` is the id react-native-webrtc keeps the connection under.
    Function("start") { (peerConnectionId: Int, microphoneMuted: Bool) in
      if ConversationIsolate.disables("levels") { return }
      try self.start(peerConnectionId, microphoneMuted: microphoneMuted)
    }

    Function("startWithBands") { (peerConnectionId: Int, microphoneMuted: Bool, onLevels: Worklet) in
      if ConversationIsolate.disables("levels") { return }
      guard let runtime = self.appContext?._uiRuntime as? WorkletRuntime else {
        throw UIRuntimeMissingException()
      }
      try self.start(peerConnectionId, microphoneMuted: microphoneMuted) { input, output in
        onLevels.schedule(on: runtime, arguments: [input, output])
      }
    }

    Function("setMicrophoneMuted") { (peerConnectionId: Int, muted: Bool) in
      self.queue.sync {
        if self.reading?.peer == peerConnectionId {
          self.latest.withLock { $0.muted = muted }
        }
      }
    }

    Function("setVoiceVolume") { (peerConnectionId: Int, volume: Double) in
      self.queue.sync {
        if self.reading?.peer == peerConnectionId {
          self.latest.withLock { $0.voiceVolume = volume }
        }
      }
    }

    // The latest reading as JavaScript reads it for the Live Activity: the microphone, then the voice.
    Function("latestLevels") { () -> [Double] in
      let levels = self.latestLevels
      return [levels.input, levels.output]
    }

    // Takes effect the next time the App leaves the foreground; a reading already paused stays paused until it returns.
    Function("setReadsInBackground") { (reads: Bool) in
      self.queue.async { self.readsInBackground = reads }
    }

    // A stop for a connection that is not the one being read leaves the reading alone.
    Function("stop") { (peerConnectionId: Int) in
      self.queue.sync {
        if self.reading?.peer == peerConnectionId { self.stopReading() }
      }
    }

    OnDestroy {
      self.diagnosticEvents = nil
      self.queue.sync { self.stopReading() }
    }
  }

  private func start(
    _ peer: Int,
    microphoneMuted: Bool,
    publish: ((Double, Double) -> Void)? = nil
  ) throws {
    let emit: (ConversationLevels) -> Void = { [latest] levels in
      let heard = latest.withLock { snapshot in
        snapshot.levels = levels
        return Self.heard(levels, muted: snapshot.muted, voiceVolume: snapshot.voiceVolume)
      }
      publish?(heard.input, heard.output)
    }
    if peer == benchmarkPeer {
      if let mode = benchmarkMode, mode != "resting" {
        queue.sync {
          self.resetReading(microphoneMuted: microphoneMuted)
          self.startBenchmark(speaking: mode == "speaking", emit: emit)
        }
      }
      return
    }
    guard let webRTC: NSObject = appContext?.nativeModule(named: "WebRTCModule") else {
      throw WebRTCModuleMissingException()
    }
    queue.sync {
      self.resetReading(microphoneMuted: microphoneMuted)
      self.startReading(peer, in: webRTC, emit: emit)
    }
  }

  // A new reading starts at full volume; the voice's playback sets its own once the voice arrives, after the offer.
  private func resetReading(microphoneMuted: Bool) {
    latest.withLock {
      $0.muted = microphoneMuted
      $0.voiceVolume = 1
    }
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
    var timerSuspended = false
    var lifecycleTokens: [NSObjectProtocol] = []

    let suspendTimer = {
      if !timerSuspended {
        timerSuspended = true
        timer.suspend()
      }
    }

    let resumeTimer = {
      if timerSuspended {
        timerSuspended = false
        timer.resume()
      }
    }

    let poll = LevelPoll(
      read: { [queue] answer in
        ArgoPeerStats.read(for: NSNumber(value: peer), in: webRTC) { report in
          // Only `media-source` and `inbound-rtp` carry audio levels; skip copying candidate/transport/codec dictionaries.
          let stats = report?.statistics.values.compactMap { stat -> LevelStat? in
            guard stat.type == "media-source" || stat.type == "inbound-rtp" else { return nil }
            return LevelStat(type: stat.type, values: stat.values)
          }

          queue.async { answer(stats) }
        }
      },
      emit: emit,
      ended: {
        // libdispatch requires a suspended timer to be resumed before cancelling.
        resumeTimer()
        timer.cancel()
        let tokens = lifecycleTokens
        lifecycleTokens.removeAll()
        tokens.forEach(NotificationCenter.default.removeObserver)
      })

    let pauseAll = { [weak self] in
      if self?.readsInBackground == true { return }
      poll.pause()
      suspendTimer()
    }

    let resumeAll = {
      poll.resume()
      resumeTimer()
    }

    let center = NotificationCenter.default
    lifecycleTokens = [
      center.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: nil) { [queue] _ in
        queue.async(execute: pauseAll)
      },
      center.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: nil) { [queue] _ in
        queue.async(execute: pauseAll)
      },
      center.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: nil) { [queue] _ in
        queue.async(execute: resumeAll)
      },
    ]

    timer.schedule(deadline: .now(), repeating: readInterval)
    timer.setEventHandler { poll.tick() }
    timer.resume()

    DispatchQueue.main.async { [queue] in
      if UIApplication.shared.applicationState != .active {
        queue.async(execute: pauseAll)
      }
    }

    reading = (peer, poll.stop)
  }

  private static var conversationCategoryOptions: AVAudioSession.CategoryOptions {
    #if compiler(>=6.2)
      return [.defaultToSpeaker, .allowBluetoothHFP, .allowBluetoothA2DP]
    #else
      return [.defaultToSpeaker, .allowBluetooth, .allowBluetoothA2DP]
    #endif
  }

  private func configureAudioSession() {
    let options = Self.conversationCategoryOptions
    Self.configureWebRtcSession(options: options)
    let session = AVAudioSession.sharedInstance()
    _ = try? session.setCategory(.playAndRecord, mode: .videoChat, options: options)
    _ = try? session.setAllowHapticsAndSystemSoundsDuringRecording(true)
    Self.applySpeakerOverride(session: session)
    observeRouteChanges()
  }

  // Keep WebRTC's own template on .videoChat + .defaultToSpeaker so it never resets back to .voiceChat (earpiece).
  private static func configureWebRtcSession(options: AVAudioSession.CategoryOptions) {
    let rtcConfig = RTCAudioSessionConfiguration.webRTC()
    rtcConfig.category = AVAudioSession.Category.playAndRecord.rawValue
    rtcConfig.mode = AVAudioSession.Mode.videoChat.rawValue
    rtcConfig.categoryOptions = options
    RTCAudioSessionConfiguration.setWebRTC(rtcConfig)

    let rtcSession = RTCAudioSession.sharedInstance()
    rtcSession.lockForConfiguration()
    defer { rtcSession.unlockForConfiguration() }
    _ = try? rtcSession.setConfiguration(rtcConfig)
  }

  private static func applySpeakerOverride(session: AVAudioSession) {
    let outputPorts = session.currentRoute.outputs.map { $0.portType.rawValue }
    if LevelCore.shouldOverrideToSpeaker(outputPortTypes: outputPorts) {
      _ = try? session.overrideOutputAudioPort(.speaker)
    } else if outputPorts.contains(where: { $0 != AVAudioSession.Port.builtInSpeaker.rawValue }) {
      _ = try? session.overrideOutputAudioPort(.none)
    }
  }

  private func observeRouteChanges() {
    guard routeObserver == nil else { return }
    routeObserver = NotificationCenter.default.addObserver(
      forName: AVAudioSession.routeChangeNotification,
      object: AVAudioSession.sharedInstance(),
      queue: nil
    ) { _ in
      Self.applySpeakerOverride(session: AVAudioSession.sharedInstance())
    }
  }

  private func stopReading() {
    if let observer = routeObserver {
      NotificationCenter.default.removeObserver(observer)
      routeObserver = nil
    }
    reading?.stop()
    reading = nil
  }
}

internal final class WebRTCModuleMissingException: Exception, @unchecked Sendable {
  override var reason: String {
    "react-native-webrtc's module was not found, so there is no peer connection to read."
  }
}

internal final class UIRuntimeMissingException: Exception, @unchecked Sendable {
  override var reason: String {
    "The UI worklet runtime is not installed; call `installOnUIRuntime` before starting the levels."
  }
}
