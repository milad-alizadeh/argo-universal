@_exported import AppKit

public typealias UIColor = NSColor
public typealias UIWindow = NSWindow
public enum UIUserInterfaceStyle { case light, dark, unspecified }
public struct UICornerRadius: Equatable {
  public let value: CGFloat
  public init(floatLiteral: CGFloat) { value = floatLiteral }
}
public enum Corners {
  case corners(
    topLeftRadius: UICornerRadius, topRightRadius: UICornerRadius, bottomLeftRadius: UICornerRadius,
    bottomRightRadius: UICornerRadius)
}
open class UIView: NSObject {
  public let native: NSView
  public init(_ view: NSView = NSView()) {
    native = view
    super.init()
    native.wantsLayer = true
  }
  public var layer: CALayer { native.layer! }
  public var window: UIWindow? { native.window }
  public weak var superview: UIView?
  public var isHidden: Bool { native.isHidden }
  public var alpha: CGFloat { native.alphaValue }
  public var autoresizingMask: NSView.AutoresizingMask {
    get { native.autoresizingMask }
    set { native.autoresizingMask = newValue }
  }
  public func addSubview(_ view: UIView) {
    view.superview = self
    native.addSubview(view.native)
  }
  public func insertSubview(_ view: UIView, at index: Int) {
    precondition(index == native.subviews.count)
    addSubview(view)
  }
  public func removeFromSuperview() {
    native.removeFromSuperview()
    superview = nil
  }
  open func layoutSubviews() {}
  public private(set) var pending = false
  public func setNeedsLayout() { pending = true }
  public func layoutIfNeeded() {
    if pending {
      pending = false
      layoutSubviews()
    }
  }
  open func willMove(toWindow: UIWindow?) {}
  open func didMoveToWindow() {}
  public static func animate(withDuration: Double, animations: () -> Void) {
    fatalError("animated effect change unsupported")
  }
  public static func animate(animations: () -> Void) {
    fatalError("animated effect change unsupported")
  }
}
extension NSView.AutoresizingMask {
  public static let flexibleWidth = Self.width
  public static let flexibleHeight = Self.height
}
open class UIVisualEffect: NSObject {}
@objc(UIGlassEffect) public final class UIGlassEffect: UIVisualEffect {
  public enum Style { case regular, clear }
  @objc(effectWithStyle:) public static func make(_ raw: Int) -> UIGlassEffect {
    precondition(raw == 0)
    return UIGlassEffect(style: .regular)
  }
  public let style: Style
  public init(style: Style) { self.style = style }
  public var isInteractive = false
  public var tintColor: UIColor?
}
public final class UIVisualEffectView: UIView {
  let glass = NSGlassEffectView()
  public let contentView = UIView()
  public init() {
    super.init(glass)
    glass.contentView = contentView.native
    glass.isHidden = true
  }
  public var cornerConfiguration: Corners? {
    didSet {
      if case .corners(let a, let b, let c, let d)? = cornerConfiguration {
        precondition(a == b && b == c && c == d, "asymmetric corners unsupported")
        glass.cornerRadius = a.value
      }
    }
  }
  public var overrideUserInterfaceStyle: UIUserInterfaceStyle = .unspecified {
    didSet {
      glass.appearance =
        overrideUserInterfaceStyle == .unspecified
        ? nil : NSAppearance(named: overrideUserInterfaceStyle == .dark ? .darkAqua : .aqua)
    }
  }
  public var effect: UIVisualEffect? {
    didSet {
      guard let effect = effect as? UIGlassEffect else {
        glass.isHidden = true
        return
      }
      precondition(
        !effect.isInteractive && effect.style == .regular && effect.tintColor == nil,
        "unsupported glass properties")
      glass.style = .regular
      glass.isHidden = false
    }
  }
}
