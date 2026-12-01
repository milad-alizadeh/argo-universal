import AVFoundation
import CoreVideo
import Foundation

func scan(_ url: URL) async throws {
  let asset = AVURLAsset(url: url)
  guard let track = try await asset.loadTracks(withMediaType: .video).first else {
    throw CocoaError(.fileReadCorruptFile)
  }
  let reader = try AVAssetReader(asset: asset)
  let output = AVAssetReaderTrackOutput(track: track, outputSettings: [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA
  ])
  reader.add(output)
  guard reader.startReading() else { throw reader.error ?? CocoaError(.fileReadUnknown) }
  print("pts_s,mean_rgb_difference,mean_chroma")
  var previous = [Int]()
  var origin: Double?
  while let sample = output.copyNextSampleBuffer() {
    guard let buffer = CMSampleBufferGetImageBuffer(sample) else { continue }
    let pts = CMSampleBufferGetPresentationTimeStamp(sample).seconds
    if origin == nil { origin = pts }
    CVPixelBufferLockBaseAddress(buffer, .readOnly)
    guard let raw = CVPixelBufferGetBaseAddress(buffer) else {
      CVPixelBufferUnlockBaseAddress(buffer, .readOnly)
      continue
    }
    let bytes = raw.assumingMemoryBound(to: UInt8.self)
    let w = CVPixelBufferGetWidth(buffer), h = CVPixelBufferGetHeight(buffer)
    let stride = CVPixelBufferGetBytesPerRow(buffer)
    var current = [Int]()
    var chroma = 0
    // The fixture's lower band contains the glow and excludes the status bar.
    for row in 0..<24 {
      let y = Int(Double(h) * (0.82 + 0.17 * Double(row) / 23))
      for col in 0..<48 {
        let x = Int(Double(w) * (0.03 + 0.94 * Double(col) / 47))
        let i = y * stride + x * 4
        let b = Int(bytes[i]), g = Int(bytes[i + 1]), r = Int(bytes[i + 2])
        current.append(contentsOf: [b, g, r])
        chroma += max(b, g, r) - min(b, g, r)
      }
    }
    CVPixelBufferUnlockBaseAddress(buffer, .readOnly)
    let difference = previous.isEmpty ? 0 : zip(current, previous).reduce(0) { $0 + abs($1.0 - $1.1) }
    print(String(format: "%.6f,%.6f,%.6f", pts - (origin ?? pts),
                 Double(difference) / Double(current.count), Double(chroma) / Double(current.count / 3)))
    previous = current
  }
  if reader.status == .failed { throw reader.error ?? CocoaError(.fileReadUnknown) }
}

guard let path = CommandLine.arguments.dropFirst().first,
      CommandLine.arguments.count == 2 else {
  FileHandle.standardError.write(Data("Usage: cadence VIDEO_PATH\n".utf8))
  exit(2)
}

try await scan(URL(fileURLWithPath: path))
