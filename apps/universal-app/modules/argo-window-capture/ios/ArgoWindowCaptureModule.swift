import ExpoModulesCore
import UIKit

public final class ArgoWindowCaptureModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ArgoWindowCapture")

    AsyncFunction("capture") { () -> String? in
      captureForegroundWindow()
    }.runOnQueue(.main)
  }
}

private func captureForegroundWindow() -> String? {
  guard UIApplication.shared.applicationState == .active else { return nil }

  let windows = UIApplication.shared.connectedScenes
    .compactMap { $0 as? UIWindowScene }
    .filter { $0.activationState == .foregroundActive }
    .compactMap(\.keyWindow)
  guard windows.count == 1, let window = windows.first, !window.isHidden else { return nil }

  let bounds = window.bounds
  let longestSide = max(bounds.width, bounds.height)
  guard bounds.width > 0, bounds.height > 0 else { return nil }

  let format = UIGraphicsImageRendererFormat()
  format.scale = min(window.traitCollection.displayScale, 1280 / longestSide)
  format.opaque = true
  var complete = false
  let image = UIGraphicsImageRenderer(size: bounds.size, format: format).jpegData(withCompressionQuality: 0.75) { _ in
    complete = window.drawHierarchy(in: CGRect(origin: .zero, size: bounds.size), afterScreenUpdates: true)
  }

  return complete ? image.base64EncodedString() : nil
}
