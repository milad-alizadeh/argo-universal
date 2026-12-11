import Foundation

private final class VoiceGlowKitBundleMarker {}

let voiceGlowKitBundle: Bundle = {
  let containingBundle = Bundle(for: VoiceGlowKitBundleMarker.self)
  guard let url = containingBundle.url(forResource: "VoiceGlowKit", withExtension: "bundle"),
        let bundle = Bundle(url: url) else {
    preconditionFailure("VoiceGlowKit.bundle is missing")
  }
  return bundle
}()
