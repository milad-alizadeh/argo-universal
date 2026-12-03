import ArgoConversationLevels
import ExpoModulesCore
import SwiftUI
import UIKit

public final class ArgoVoiceGlowModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ArgoVoiceGlow")
    View(ArgoVoiceGlowView.self)
    View(ArgoComposerBlurView.self) {}
  }
}

final class ArgoComposerBlurView: ExpoView {
  private let effect = UIVisualEffectView(effect: UIBlurEffect(style: .systemMaterial))
  private let gradient = ComposerBlurMask()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = false
    gradient.fade.colors = [UIColor.clear.cgColor, UIColor.black.cgColor]
    addSubview(effect)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    guard effect.frame != bounds || effect.mask == nil else { return }
    effect.frame = bounds
    gradient.frame = effect.bounds
    effect.mask = gradient
  }
}

private final class ComposerBlurMask: UIView {
  override class var layerClass: AnyClass { CAGradientLayer.self }

  var fade: CAGradientLayer { layer as! CAGradientLayer }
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
