import ArgoConversationLevels
import ExpoModulesCore
import SwiftUI

public final class ArgoVoiceGlowModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ArgoVoiceGlow")
    View(ArgoVoiceGlowView.self)
  }
}

final class ArgoVoiceGlowProps: ExpoSwiftUI.ViewProps {
  @Field var active: Bool = false
  @Field var dark: Bool = false
}

struct ArgoVoiceGlowView: ExpoSwiftUI.View, ExpoSwiftUI.WithHostingView {
  @ObservedObject var props: ArgoVoiceGlowProps

  var body: some View {
    let levels = appContext?.moduleRegistry.get(moduleWithName: "ArgoConversationLevels")
      as? ArgoConversationLevelsModule
    let active = props.active

    VoiceGlow(
      type: .mobile,
      levelProvider: { [weak levels] in
        guard active, let levels else { return 0 }
        let snapshot = levels.latestLevels
        return max(snapshot.input, snapshot.output)
      },
      active: active,
      theme: props.dark ? .dark : .light
    ) {
      Color.clear
    }
    // Fade over the 96 points that voice-glow.ios.tsx places above the Composer.
    .mask {
      VStack(spacing: 0) {
        LinearGradient(colors: [.clear, .black], startPoint: .top, endPoint: .bottom)
          .frame(height: 96)
        Rectangle()
      }
    }
    .allowsHitTesting(false)
    .accessibilityHidden(true)
  }
}
