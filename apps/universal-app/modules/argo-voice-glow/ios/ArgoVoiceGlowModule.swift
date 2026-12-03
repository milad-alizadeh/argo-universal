import ArgoConversationLevels
import ExpoModulesCore
import SwiftUI
import UIKit

public final class ArgoVoiceGlowModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ArgoVoiceGlow")
    View(ArgoVoiceGlowView.self)
    View(ArgoComposerScrollEdgeView.self) {
      Prop("scrollViewTag") { (view: ArgoComposerScrollEdgeView, tag: Int?) in
        view.scrollViewTag = tag
      }
      Prop("composerTag") { (view: ArgoComposerScrollEdgeView, tag: Int?) in
        view.composerTag = tag
      }
      OnViewDidUpdateProps { (view: ArgoComposerScrollEdgeView) in
        view.updateEdge()
      }
    }
  }
}

final class ArgoComposerScrollEdgeView: ExpoView {
  private var disconnect: (() -> Void)?
  var scrollViewTag: Int?
  var composerTag: Int?

  func updateEdge() {
    disconnect?()
    disconnect = nil

    guard #available(iOS 26.0, *), window != nil, let scrollViewTag, let composerTag,
          let composer = appContext?.findView(withTag: composerTag, ofType: UIView.self),
          let component = appContext?.findView(withTag: scrollViewTag, ofType: UIView.self),
          let scrollView = component.subviews.compactMap({ $0 as? UIScrollView }).first
            ?? (component as? UIScrollView) else { return }

    let effect = scrollView.bottomEdgeEffect
    let previousStyle = effect.style
    let wasHidden = effect.isHidden
    effect.style = .soft
    effect.isHidden = false

    let edge = UIScrollEdgeElementContainerInteraction()
    edge.edge = .bottom
    edge.scrollView = scrollView
    composer.addInteraction(edge)
    disconnect = { [weak composer, weak scrollView] in
      composer?.removeInteraction(edge)
      scrollView?.bottomEdgeEffect.style = previousStyle
      scrollView?.bottomEdgeEffect.isHidden = wasHidden
    }
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    updateEdge()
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
