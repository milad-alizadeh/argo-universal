import CoreImage
import CoreMedia
import QuartzCore
import ScreenCaptureKit

// The long side of a kept frame, as for every mobile capture: small enough for an Agent, and under the size limit.
let frameLongSide: CGFloat = 1280

// One frame a second is all an Agent that thinks in turns needs; the rest are dropped as they arrive.
private let keepInterval: CFTimeInterval = 1

/*
 * One Screen share on iOS 27 and later. The system's content sharing picker asks the person each time; the stream then
 * delivers the display in this process, and only the newest frame is kept, in memory, until a request asks for it. The
 * stream ends when the person stops it from the system's controls, the screen locks, or Argo stops it.
 */
@available(iOS 27.0, *)
final class ScreenShare: NSObject, SCContentSharingPickerObserver, SCStreamDelegate, SCStreamOutput {
  private let picker = SCContentSharingPicker.shared
  private let queue = DispatchQueue(label: "dev.argo.screen-share", qos: .utility)
  private let context = CIContext(options: [.cacheIntermediates: false])
  private let lock = NSLock()
  private let onStopped: () -> Void
  private var stream: SCStream?
  private var started: ((Bool) -> Void)?
  private var latest: CVPixelBuffer?
  private var keptAt: CFTimeInterval = 0

  init(onStopped: @escaping () -> Void) {
    self.onStopped = onStopped
  }

  // Shows the system picker for the whole display; `done` hears whether frames are arriving.
  func start(_ done: @escaping (Bool) -> Void) {
    started = done
    picker.add(self)
    picker.isActive = true
    picker.present(using: .display)
  }

  func stop() {
    end()
    finishStart(false)
  }

  // The newest frame as a base64 JPEG, or nil when none has arrived yet.
  func frame() -> String? {
    lock.lock()
    let pixels = latest
    lock.unlock()

    guard let pixels else { return nil }

    var image = CIImage(cvPixelBuffer: pixels)
    let longest = max(image.extent.width, image.extent.height)

    if longest > frameLongSide {
      let scale = frameLongSide / longest
      image = image.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
    }

    let options = [CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String): 0.7]
    let space = CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB()

    return context.jpegRepresentation(of: image, colorSpace: space, options: options)?.base64EncodedString()
  }

  private func end() {
    stream?.stopCapture(completionHandler: nil)
    picker.isActive = false
    picker.remove(self)
    stream = nil
    lock.lock()
    latest = nil
    lock.unlock()
  }

  private func finishStart(_ allowed: Bool) {
    let done = started
    started = nil
    done?(allowed)
  }

  // Asks the system for frames no larger than Argo keeps, so it never scales a full Retina frame only to shrink it.
  private func configuration(for filter: SCContentFilter) -> SCStreamConfiguration {
    let pixels = CGSize(
      width: filter.contentRect.width * CGFloat(filter.pointPixelScale),
      height: filter.contentRect.height * CGFloat(filter.pointPixelScale)
    )
    let scale = min(1, frameLongSide / max(pixels.width, pixels.height, 1))
    let configuration = SCStreamConfiguration()
    configuration.width = Int(pixels.width * scale)
    configuration.height = Int(pixels.height * scale)
    configuration.capturesAudio = false

    return configuration
  }

  // The picker may call from any queue; the share's state is only touched on main.
  func contentSharingPicker(_ picker: SCContentSharingPicker, didCancelFor stream: SCStream?) {
    DispatchQueue.main.async { [weak self] in self?.declined() }
  }

  func contentSharingPickerStartDidFailWithError(_ error: Error) {
    DispatchQueue.main.async { [weak self] in self?.declined() }
  }

  func contentSharingPicker(_ picker: SCContentSharingPicker, didUpdateWith filter: SCContentFilter, for stream: SCStream?) {
    DispatchQueue.main.async { [weak self] in self?.allowed(filter) }
  }

  private func declined() {
    guard started != nil else { return }

    end()
    finishStart(false)
  }

  // iOS shares the whole display only, so a share already streaming keeps its one stream.
  private func allowed(_ filter: SCContentFilter) {
    guard stream == nil, started != nil else { return }

    let next = SCStream(filter: filter, configuration: configuration(for: filter), delegate: self)

    do {
      try next.addStreamOutput(self, type: .screen, sampleHandlerQueue: queue)
    } catch {
      end()
      finishStart(false)

      return
    }

    self.stream = next
    next.startCapture { [weak self] error in
      DispatchQueue.main.async {
        if error != nil { self?.end() }
        self?.finishStart(error == nil)
      }
    }
  }

  func stream(_ stream: SCStream, didStopWithError error: Error) {
    DispatchQueue.main.async { [weak self] in
      guard let self, self.stream === stream else { return }

      self.end()
      self.onStopped()
    }
  }

  func stream(_ stream: SCStream, didOutputSampleBuffer sampleBuffer: CMSampleBuffer, of type: SCStreamOutputType) {
    guard type == .screen, let pixels = sampleBuffer.imageBuffer else { return }

    let now = CACurrentMediaTime()

    guard now - keptAt >= keepInterval else { return }

    keptAt = now
    lock.lock()
    latest = pixels
    lock.unlock()
  }
}
