import ArgoConversationLevels
import ExpoModulesCore
import SwiftUI

public final class ArgoVoiceGlowModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ArgoVoiceGlow")
    View(ArgoVoiceGlowView.self)
  }
}

final class ArgoVoiceGlowProps: ExpoSwiftUI.ViewProps, ExpoSwiftUI.SafeAreaControllable {
  var ignoreSafeArea: ExpoSwiftUI.IgnoreSafeArea? = .container
  @Field var active: Bool = false
  @Field var dark: Bool = false
  @Field var fadeHeight: Double = 96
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
    // Fade over the same space above the Composer as the Feed does.
    .mask {
      VStack(spacing: 0) {
        LinearGradient(colors: [.clear, .black], startPoint: .top, endPoint: .bottom)
          .frame(height: props.fadeHeight)
        Rectangle()
      }
    }
    .allowsHitTesting(false)
    .accessibilityHidden(true)
  }
}
