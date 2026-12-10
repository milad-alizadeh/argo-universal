import Foundation

/// How loud the microphone and the voice are, as the peer's stats give them: linear, from 0 to 1.
struct ConversationLevels: Equatable {
  var input: Double
  var output: Double

  static let silent = ConversationLevels(input: 0, output: 0)
}

/// One stat of a peer's report, reduced to what a level needs.
struct LevelStat {
  let type: String
  let values: [String: Any]
}

/// The level path with no Expo and no WebRTC in it, so it runs on a Mac (`swift test` in `../swift-tests`).
enum LevelCore {
  static func benchmarkLevels(speaking: Bool, time: Double) -> ConversationLevels {
    let output = speaking ? 0.5 + 0.4 * sin(2 * .pi * 0.7 * time) : 0
    return ConversationLevels(input: 0, output: output)
  }

  /// The sent microphone's level is the audio `media-source` stat's; the received voice's is the audio `inbound-rtp` stat's.
  static func levels(of stats: [LevelStat]) -> ConversationLevels {
    var levels = ConversationLevels.silent

    for stat in stats where isAudio(stat) {
      if stat.type == "media-source" { levels.input = level(of: stat) }
      if stat.type == "inbound-rtp" { levels.output = level(of: stat) }
    }
    return levels
  }

  /// The voice's level as it arrives. libwebrtc measures a received voice after the volume the person chose, so a quiet volume would hold
  /// the glow still while the voice speaks; the glow follows the voice itself, as the web's meter does. A silenced voice reads as silence,
  /// and a volume under a tenth is undone only that far, so its noise never reads as a loud voice.
  static func voiceBeforeVolume(_ measured: Double, volume: Double) -> Double {
    guard volume > 0 else { return 0 }
    return min(1, measured / max(volume, quietestUndoneVolume))
  }

  static let quietestUndoneVolume = 0.1

  /// True when the phone's current audio outputs are only the built-in earpiece (receiver) with no headphones, Bluetooth,
  /// or other external output connected, so Conversation audio should override to the loudspeaker.
  static func shouldOverrideToSpeaker(outputPortTypes: [String]) -> Bool {
    guard !outputPortTypes.isEmpty else { return false }
    return outputPortTypes.allSatisfy { $0 == builtInReceiverPort }
  }

  static let builtInReceiverPort = "Receiver"

  private static func isAudio(_ stat: LevelStat) -> Bool {
    stat.values["kind"] as? String == "audio" || stat.values["mediaType"] as? String == "audio"
  }

  private static func level(of stat: LevelStat) -> Double {
    guard let level = (stat.values["audioLevel"] as? NSNumber)?.doubleValue, level.isFinite else { return 0 }
    return level
  }
}

/// One poll of a peer's levels: a read at a time, and nothing after it ends but silence. It ends when it is stopped or when a read finds the connection gone. Not thread-safe; its owner keeps every call on one queue.
final class LevelPoll {
  private let read: (@escaping ([LevelStat]?) -> Void) -> Void
  private let emit: (ConversationLevels) -> Void
  private let ended: () -> Void
  private var reading = false
  private var paused = false
  private var stopped = false

  /// `read` answers nil when the connection is gone; `ended` is called once, when the poll stops for either reason.
  init(
    read: @escaping (@escaping ([LevelStat]?) -> Void) -> Void,
    emit: @escaping (ConversationLevels) -> Void,
    ended: @escaping () -> Void
  ) {
    self.read = read
    self.emit = emit
    self.ended = ended
  }

  /// Reads the levels unless paused, stopped, or the read before it is still out.
  func tick() {
    if stopped || paused || reading { return }
    reading = true
    read { [self] stats in
      reading = false
      if stopped || paused { return }
      guard let stats else { return stop() }
      emit(LevelCore.levels(of: stats))
    }
  }

  /// Pauses reads while the app is backgrounded or inactive, resting levels to silence without ending the poll.
  func pause() {
    if stopped || paused { return }
    paused = true
    emit(.silent)
  }

  /// Resumes reads once the app returns to the foreground.
  func resume() {
    if stopped || !paused { return }
    paused = false
  }

  /// Rests the levels; a read still out is dropped when it answers.
  func stop() {
    if stopped { return }
    stopped = true
    paused = false
    emit(.silent)
    ended()
  }
}
