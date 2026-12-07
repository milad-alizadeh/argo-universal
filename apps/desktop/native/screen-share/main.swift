// Argo's Screen share on macOS: Apple's own content sharing picker asks the person, and a still picture is taken from
// what they picked only when the Agent asks. Nothing records between asks. The desktop App's main process talks to this
// helper in JSON lines: `{"id":1,"type":"pick"}`, `{"id":2,"type":"frame"}` and `{"type":"stop"}` in, replies out.

import AppKit
import ScreenCaptureKit

// The longest side of a picture, in pixels; the Agent reads it as a JPEG at 0.7 quality.
let frameLongSide = 1280.0
let jpegQuality = 0.7

struct Request: Decodable {
  let id: Int?
  let type: String
}

func send(_ message: [String: Any]) {
  guard let data = try? JSONSerialization.data(withJSONObject: message) else { return }

  FileHandle.standardOutput.write(data + Data("\n".utf8))
}

@MainActor
final class ScreenShare: NSObject, SCContentSharingPickerObserver {
  private let picker = SCContentSharingPicker.shared
  private var filter: SCContentFilter?
  private var asking: Int?

  // One picker at a time; the person's Share or Cancel answers it, however long they take.
  func pick(_ id: Int) {
    guard asking == nil else { return send(["id": id, "result": "declined"]) }

    asking = id
    var configuration = SCContentSharingPickerConfiguration()
    configuration.allowedPickerModes = [.singleDisplay, .singleWindow, .singleApplication]
    picker.defaultConfiguration = configuration
    picker.add(self)
    picker.isActive = true
    picker.present()
  }

  func frame(_ id: Int) {
    guard let filter else { return send(["id": id, "frame": NSNull()]) }

    Task {
      let frame = try? await picture(of: filter)
      send(["id": id, "frame": frame ?? NSNull()])
    }
  }

  func stop() {
    filter = nil
    answer("declined")
    picker.isActive = false
    picker.remove(self)
  }

  private func answer(_ result: String) {
    guard let id = asking else { return }

    asking = nil
    send(["id": id, "result": result])
  }

  private func picked(_ chosen: SCContentFilter) {
    filter = chosen
    answer("shared")
  }

  private func ended(_ result: String) {
    answer(result)

    if filter == nil {
      picker.isActive = false
      picker.remove(self)
    }
  }

  nonisolated func contentSharingPicker(
    _ picker: SCContentSharingPicker, didUpdateWith filter: SCContentFilter, for stream: SCStream?
  ) {
    Task { @MainActor in self.picked(filter) }
  }

  nonisolated func contentSharingPicker(_ picker: SCContentSharingPicker, didCancelFor stream: SCStream?) {
    Task { @MainActor in self.ended("declined") }
  }

  nonisolated func contentSharingPickerStartDidFailWithError(_ error: Error) {
    Task { @MainActor in self.ended("failed") }
  }
}

// A still picture of the picked content, no longer than 1,280 px on its long side, as a base64 JPEG.
func picture(of filter: SCContentFilter) async throws -> String? {
  let scale = Double(filter.pointPixelScale)
  let width = Double(filter.contentRect.width) * scale
  let height = Double(filter.contentRect.height) * scale
  let fit = min(1, frameLongSide / max(width, height, 1))
  let configuration = SCStreamConfiguration()
  configuration.width = Int((width * fit).rounded())
  configuration.height = Int((height * fit).rounded())
  configuration.showsCursor = true

  let image = try await SCScreenshotManager.captureImage(
    contentFilter: filter, configuration: configuration)
  let jpeg = NSBitmapImageRep(cgImage: image).representation(
    using: .jpeg, properties: [.compressionFactor: jpegQuality])

  return jpeg?.base64EncodedString()
}

@MainActor let share = MainActor.assumeIsolated { ScreenShare() }

func handle(_ line: String) {
  guard let request = try? JSONDecoder().decode(Request.self, from: Data(line.utf8)) else { return }

  Task { @MainActor in
    switch (request.type, request.id) {
    case ("pick", let id?): share.pick(id)
    case ("frame", let id?): share.frame(id)
    case ("stop", _): share.stop()
    default: break
    }
  }
}

// The App closing its end means it quit, so the helper goes too.
Thread.detachNewThread {
  while let line = readLine() { handle(line) }
  exit(0)
}

NSApplication.shared.setActivationPolicy(.accessory)
NSApplication.shared.run()
