import Foundation

/// Grok voice's wire audio: mono PCM16, little-endian, base64 in JSON (xAI's WebRTC voice guide). The scales are the
/// guide's, as `pcm-audio.ts` writes them for a browser: negative samples use 0x8000, positive 0x7FFF, playback 32768.
public enum PcmCore {
  private static let negativeScale = Float(0x8000)
  private static let positiveScale = Float(0x7FFF)
  private static let decodeScale = Float(32768)

  /// A sample from -1 to 1 as PCM16, clipped at full scale and cut toward zero, as an Int16Array stores it.
  public static func sample(_ value: Float) -> Int16 {
    let clipped = min(max(value, -1), 1)
    let scaled = clipped < 0 ? clipped * negativeScale : clipped * positiveScale
    return Int16(scaled.rounded(.towardZero))
  }

  public static func encode(_ samples: [Float]) -> String {
    var bytes = [UInt8]()
    bytes.reserveCapacity(samples.count * 2)
    for value in samples {
      let bits = UInt16(bitPattern: sample(value))
      bytes.append(UInt8(bits & 0xFF))
      bytes.append(UInt8(bits >> 8))
    }
    return Data(bytes).base64EncodedString()
  }

  /// The samples a delta carries, from -1 to 1. A delta that is not base64 carries none; an odd last byte is dropped.
  public static func decode(_ base64: String) -> [Float] {
    guard let data = Data(base64Encoded: base64) else { return [] }
    let bytes = [UInt8](data)
    var samples = [Float]()
    samples.reserveCapacity(bytes.count / 2)
    var index = 0
    while index + 1 < bytes.count {
      let bits = UInt16(bytes[index]) | (UInt16(bytes[index + 1]) << 8)
      samples.append(Float(Int16(bitPattern: bits)) / decodeScale)
      index += 2
    }
    return samples
  }

  public static func rms(_ samples: [Float]) -> Double {
    guard !samples.isEmpty else { return 0 }
    let sum = samples.reduce(Float(0)) { $0 + $1 * $1 }
    return Double((sum / Float(samples.count)).squareRoot())
  }

  /// The guide's capture size: 100 ms of samples at this rate.
  public static func chunkSamples(sampleRate: Double) -> Int {
    Int((sampleRate / 10).rounded())
  }
}

/// Gathers captured samples into fixed chunks. A muted chunk is silence of the same length, so the provider's turn
/// detection keeps time while the person is muted.
public struct PcmChunker {
  public let size: Int
  private var pending: [Float] = []

  public init(size: Int) {
    self.size = size
  }

  public mutating func append(_ samples: [Float], muted: Bool) -> [[Float]] {
    pending.append(contentsOf: muted ? [Float](repeating: 0, count: samples.count) : samples)
    var chunks = [[Float]]()
    while pending.count >= size {
      chunks.append(Array(pending.prefix(size)))
      pending.removeFirst(size)
    }
    return chunks
  }

  public mutating func reset() {
    pending.removeAll()
  }
}
