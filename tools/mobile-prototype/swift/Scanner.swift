import AppKit
import CoreImage

private var preview: NSImage?
private let decoder = CIDetector(ofType: CIDetectorTypeQRCode, context: nil,
                                 options: [CIDetectorAccuracy: CIDetectorAccuracyHigh])
private let context = CIContext()

// Only generated test pixels. No URLs, camera sessions or pairing credentials.
private func pixels(_ kind: Int32) -> CGImage? {
  let bounds = CGRect(x: 0, y: 0, width: 320, height: 320)
  var frame = CIImage(color: .white).cropped(to: bounds)
  if kind != 0 {
    let message = kind == 1 ? "fixture-invalid" : "fixture-rotated"
    guard let qr = CIFilter(name: "CIQRCodeGenerator", parameters: [
      "inputMessage": Data(message.utf8), "inputCorrectionLevel": "M"
    ])?.outputImage else { return nil }
    let scaled = qr.oriented(kind == 1 ? .up : .right)
      .transformed(by: CGAffineTransform(scaleX: 9, y: 9))
    let dx = floor(bounds.midX - scaled.extent.midX)
    let dy = floor(bounds.midY - scaled.extent.midY)
    frame = scaled.transformed(by: CGAffineTransform(translationX: dx, y: dy)).composited(over: frame)
  }
  return context.createCGImage(frame, from: bounds)
}

@_cdecl("camera_preview")
public func cameraPreview(_ clear: Bool) -> UnsafeMutableRawPointer? {
  if clear { preview = nil }
  return preview.map { Unmanaged.passUnretained($0).toOpaque() }
}

@_cdecl("decode_test_image")
public func decodeTestImage(_ kind: Int32, _ buffer: UnsafeMutablePointer<UInt8>, _ cap: Int32) -> Int32 {
  guard let bitmap = pixels(kind), let decoder else { return -1 }
  let results = BarcodeUtils.getResultFrom(decoder.features(in: CIImage(cgImage: bitmap))).compactMap { $0 }
  guard !results.isEmpty else { return 0 }
  guard results.count == 1, let data = try? JSONSerialization.data(withJSONObject: results[0], options: [.sortedKeys]),
        data.count < cap else { return -1 }
  preview = NSImage(cgImage: bitmap, size: .zero)
  data.copyBytes(to: buffer, count: data.count)
  return Int32(data.count)
}
