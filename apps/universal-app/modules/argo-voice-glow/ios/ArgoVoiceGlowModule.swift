import ArgoConversationLevels
import ExpoModulesCore
import SwiftUI
import UIKit

public final class ArgoVoiceGlowModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ArgoVoiceGlow")
    View(ArgoVoiceGlowView.self)
    View(ArgoComposerBlurView.self) {
      Prop("radius") { (view: ArgoComposerBlurView, radius: Double) in
        view.setRadius(CGFloat(radius))
      }
    }
  }
}

final class ArgoComposerBlurView: ExpoView {
  private let effect = UIVisualEffectView(effect: UIBlurEffect(style: .systemMaterial))
  private let gradient = ComposerBlurMask()
  private var radius: CGFloat = 0

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = false
    gradient.fade.colors = [UIColor.clear.cgColor, UIColor.black.cgColor]
    gradient.fade.maskedCorners = [.layerMinXMaxYCorner, .layerMaxXMaxYCorner]
    addSubview(effect)
  }

  func setRadius(_ radius: CGFloat) {
    self.radius = radius
    setNeedsLayout()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    let corners = min(radius, bounds.height)
    guard effect.frame != bounds || effect.mask == nil ||
          gradient.fade.cornerRadius != corners else { return }
    effect.frame = bounds
    gradient.frame = effect.bounds
    gradient.fade.cornerRadius = corners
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
      mood: VoiceGlowRaster.mood,
      active: active,
      theme: props.dark ? .dark : .light,
      options: VoiceGlowRaster.options(dark: props.dark)
    ) {
      Color.clear
    }
    // Fade the light into the Feed above the Composer only when a fade height is requested.
    .modifier(TopFadeMask(fadeHeight: props.fadeHeight))
    .allowsHitTesting(false)
    .accessibilityHidden(true)
  }
}

private struct TopFadeMask: ViewModifier {
  let fadeHeight: Double

  @ViewBuilder
  func body(content: Content) -> some View {
    if fadeHeight > 0 {
      content.mask {
        VStack(spacing: 0) {
          LinearGradient(colors: [.clear, .black], startPoint: .top, endPoint: .bottom)
            .frame(height: fadeHeight)
          Rectangle()
        }
      }
    } else {
      content
    }
  }
}
