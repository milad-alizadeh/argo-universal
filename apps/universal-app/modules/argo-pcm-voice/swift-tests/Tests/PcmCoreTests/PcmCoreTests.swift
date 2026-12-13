import XCTest

@testable import PcmCore

// The vectors are `../../../fixtures/pcm-vectors.json`, written by the browser's own encoder.
private func loadVectors() throws -> [String: [[String: Any]]] {
  let path = URL(fileURLWithPath: #filePath)
    .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    .appendingPathComponent("fixtures/pcm-vectors.json")
  return try JSONSerialization.jsonObject(with: Data(contentsOf: path)) as? [String: [[String: Any]]] ?? [:]
}

private func samples(_ value: Any?) -> [Float] {
  (value as? [Double] ?? []).map(Float.init)
}

final class PcmCoreTests: XCTestCase {
  func testEncodesAsTheBrowserDoes() throws {
    let cases = try XCTUnwrap(loadVectors()["encode"])
    XCTAssertFalse(cases.isEmpty)
    for each in cases {
      XCTAssertEqual(PcmCore.encode(samples(each["samples"])), each["base64"] as? String)
    }
  }

  func testDecodesAsTheBrowserDoes() throws {
    let cases = try XCTUnwrap(loadVectors()["decode"])
    XCTAssertFalse(cases.isEmpty)
    for each in cases {
      XCTAssertEqual(PcmCore.decode(each["base64"] as? String ?? ""), samples(each["samples"]))
    }
  }

  func testADeltaThatIsNotBase64PlaysNothing() {
    XCTAssertEqual(PcmCore.decode("not base64!"), [])
  }

  func testChunksAHundredMillisecondsAtATime() {
    XCTAssertEqual(PcmCore.chunkSamples(sampleRate: 24000), 2400)

    var chunker = PcmChunker(size: 4)
    XCTAssertEqual(chunker.append([0.1, 0.2, 0.3], muted: false), [])
    XCTAssertEqual(chunker.append([0.4, 0.5, 0.6, 0.7, 0.8, 0.9], muted: false), [[0.1, 0.2, 0.3, 0.4], [0.5, 0.6, 0.7, 0.8]])
    chunker.reset()
    XCTAssertEqual(chunker.append([0.1, 0.2, 0.3, 0.4], muted: false), [[0.1, 0.2, 0.3, 0.4]])
  }

  func testAMutedMicrophoneSendsSilenceOfTheSameLength() {
    var chunker = PcmChunker(size: 2)
    XCTAssertEqual(chunker.append([0.5, 0.5, 0.5], muted: true), [[0, 0]])
    XCTAssertEqual(chunker.append([0.5], muted: false), [[0, 0.5]])
  }

  func testLoudnessIsTheRootMeanSquare() {
    XCTAssertEqual(PcmCore.rms([]), 0)
    XCTAssertEqual(PcmCore.rms([0.5, -0.5]), 0.5, accuracy: 1e-9)
  }
}
