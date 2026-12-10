import XCTest

@testable import LevelCore

// The vectors are `../../../fixtures/level-vectors.json`: stats reports as the peer gives them, and the levels each one holds.
private struct Vector {
  let name: String
  let stats: [LevelStat]
  let levels: ConversationLevels
}

private func levels(_ value: Any?) -> ConversationLevels {
  let pair = value as? [String: Double] ?? [:]
  return ConversationLevels(input: pair["input"] ?? -1, output: pair["output"] ?? -1)
}

private func loadVectors() throws -> [Vector] {
  let path = URL(fileURLWithPath: #filePath)
    .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    .appendingPathComponent("fixtures/level-vectors.json")
  let cases = try JSONSerialization.jsonObject(with: Data(contentsOf: path)) as? [[String: Any]] ?? []
  return cases.map { each in
    let stats = (each["stats"] as? [[String: Any]] ?? []).map { stat in
      LevelStat(type: stat["type"] as? String ?? "", values: stat["values"] as? [String: Any] ?? [:])
    }
    return Vector(name: each["name"] as? String ?? "", stats: stats, levels: levels(each["levels"]))
  }
}

private func audio(_ type: String, _ level: Double) -> LevelStat {
  LevelStat(type: type, values: ["kind": "audio", "audioLevel": level])
}

/// Stands in for the peer: holds each read until the test answers it.
private final class Reads {
  var pending: [([LevelStat]?) -> Void] = []
  var emitted: [ConversationLevels] = []
  var ended = 0

  lazy var poll = LevelPoll(
    read: { [unowned self] answer in pending.append(answer) },
    emit: { [unowned self] levels in emitted.append(levels) },
    ended: { [unowned self] in ended += 1 })
}

final class LevelCoreTests: XCTestCase {
  func testBenchmarkEmitsSilenceOrTheSteppedVoice() {
    XCTAssertEqual(LevelCore.benchmarkLevels(speaking: false, time: 0.5), .silent)
    XCTAssertEqual(LevelCore.benchmarkLevels(speaking: true, time: 0), ConversationLevels(input: 0, output: 0.5))
    XCTAssertEqual(LevelCore.benchmarkLevels(speaking: true, time: 0.5).output, 0.8236067977, accuracy: 1e-9)
  }

  func testReadsTheLevelsOfEachReport() throws {
    let vectors = try loadVectors()

    XCTAssertFalse(vectors.isEmpty)
    for vector in vectors {
      XCTAssertEqual(LevelCore.levels(of: vector.stats), vector.levels, vector.name)
    }
  }

  func testALevelThatIsNotFiniteReadsAsSilence() {
    let stats = [audio("media-source", .nan), audio("inbound-rtp", .infinity)]

    XCTAssertEqual(LevelCore.levels(of: stats), .silent)
  }

  // libwebrtc measures the voice after the person's volume, so the glow undoes it to follow the voice as it arrives.
  func testTheVoiceReadsAsItArrivesAtAnyVolume() {
    XCTAssertEqual(LevelCore.voiceBeforeVolume(0.23, volume: 0.46), 0.5, accuracy: 1e-9)
    XCTAssertEqual(LevelCore.voiceBeforeVolume(0.23, volume: 1), 0.23, accuracy: 1e-9)
    XCTAssertEqual(LevelCore.voiceBeforeVolume(0.6, volume: 0.46), 1)
  }

  func testAVeryQuietVolumeIsUndoneOnlyToATenth() {
    XCTAssertEqual(LevelCore.voiceBeforeVolume(0.004, volume: 0.01), 0.04, accuracy: 1e-9)
  }

  func testASilencedVoiceReadsAsSilence() {
    XCTAssertEqual(LevelCore.voiceBeforeVolume(0, volume: 0), 0)
    XCTAssertEqual(LevelCore.voiceBeforeVolume(0.2, volume: -1), 0)
  }

  func testOverridesToSpeakerOnlyWhenRoutedToEarpiece() {
    XCTAssertTrue(LevelCore.shouldOverrideToSpeaker(outputPortTypes: [LevelCore.builtInReceiverPort]))
    XCTAssertFalse(LevelCore.shouldOverrideToSpeaker(outputPortTypes: ["Speaker"]))
    XCTAssertFalse(LevelCore.shouldOverrideToSpeaker(outputPortTypes: ["Headphones"]))
    XCTAssertFalse(LevelCore.shouldOverrideToSpeaker(outputPortTypes: ["BluetoothHFP"]))
    XCTAssertFalse(LevelCore.shouldOverrideToSpeaker(outputPortTypes: [LevelCore.builtInReceiverPort, "BluetoothA2DPOutput"]))
    XCTAssertFalse(LevelCore.shouldOverrideToSpeaker(outputPortTypes: []))
  }

  func testEachTickEmitsTheLevelsItRead() {
    let reads = Reads()

    reads.poll.tick()
    reads.pending.removeFirst()([audio("media-source", 0.04), audio("inbound-rtp", 0.16)])

    XCTAssertEqual(reads.emitted, [ConversationLevels(input: 0.04, output: 0.16)])
  }

  func testATickWaitsForTheReadBeforeIt() {
    let reads = Reads()

    reads.poll.tick()
    reads.poll.tick()
    XCTAssertEqual(reads.pending.count, 1)

    reads.pending.removeFirst()([])
    reads.poll.tick()
    XCTAssertEqual(reads.pending.count, 1)
  }

  func testStoppingRestsTheLevelsAndDropsALateRead() {
    let reads = Reads()

    reads.poll.tick()
    reads.poll.stop()
    reads.pending.removeFirst()([audio("media-source", 0.5)])
    reads.poll.tick()

    XCTAssertEqual(reads.emitted, [.silent])
    XCTAssertTrue(reads.pending.isEmpty)
    XCTAssertEqual(reads.ended, 1)
  }

  func testAConnectionThatIsGoneEndsThePoll() {
    let reads = Reads()

    reads.poll.tick()
    reads.pending.removeFirst()(nil)
    reads.poll.tick()
    reads.poll.stop()

    XCTAssertEqual(reads.emitted, [.silent])
    XCTAssertTrue(reads.pending.isEmpty)
    XCTAssertEqual(reads.ended, 1)
  }

  func testPausingStopsPollingInBackgroundAndResumingRestoresIt() {
    let reads = Reads()

    reads.poll.tick()
    reads.pending.removeFirst()([audio("media-source", 0.4), audio("inbound-rtp", 0.2)])
    XCTAssertEqual(reads.emitted, [ConversationLevels(input: 0.4, output: 0.2)])

    reads.poll.pause()
    XCTAssertEqual(reads.emitted, [ConversationLevels(input: 0.4, output: 0.2), .silent])

    reads.poll.tick()
    XCTAssertTrue(reads.pending.isEmpty)
    XCTAssertEqual(reads.ended, 0)

    reads.poll.resume()
    reads.poll.tick()
    XCTAssertEqual(reads.pending.count, 1)
    reads.pending.removeFirst()([audio("media-source", 0.1), audio("inbound-rtp", 0.3)])
    XCTAssertEqual(reads.emitted.last, ConversationLevels(input: 0.1, output: 0.3))
  }
}
