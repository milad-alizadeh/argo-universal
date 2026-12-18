import ExpoModulesCore

private var component: GlassView?
private var card: NSBox?
@_cdecl("expo_glass")
public func mount(
  _ pointer: UnsafeRawPointer?, _ x: Double, _ y: Double, _ width: Double, _ height: Double,
  _ dark: Int32
) -> Int32 {
  guard let pointer else {
    component?.willMove(toWindow: nil)
    component?.removeFromSuperview()
    component?.didMoveToWindow()
    component = nil
    card = nil
    return 0
  }
  let root = Unmanaged<NSView>.fromOpaque(pointer).takeUnretainedValue()
  let view = component ?? GlassView()
  view.native.frame = NSRect(x: x, y: y, width: width, height: height)
  let opaque = dark < 0
  let night = dark == 1 || dark == -2
  if opaque {
    let background = card ?? NSBox()
    background.boxType = .custom
    background.borderWidth = 0
    background.titlePosition = .noTitle
    background.frame = view.native.bounds
    background.cornerRadius = height / 2
    let channel: CGFloat = night ? 23.0 / 255.0 : 1
    background.fillColor = NSColor(srgbRed: channel, green: channel, blue: channel, alpha: 1)
    if card == nil {
      view.native.addSubview(background, positioned: .above, relativeTo: nil)
      card = background
    }
  } else {
    card?.removeFromSuperview()
    card = nil
  }
  view.setGlassStyle(opaque ? GlassStyle.none : .regular)
  view.setBorderRadius(height / 2)
  view.setInteractive(false)
  view.setColorScheme(night ? .dark : .light)
  if component == nil {
    view.willMove(toWindow: root.window)
    root.addSubview(view.native)
    view.didMoveToWindow()
    component = view
  }
  view.layoutIfNeeded()
  guard let glass = view.native.subviews.compactMap({ $0 as? NSGlassEffectView }).first,
    glass.isHidden == opaque, glass.window != nil,
    opaque || glass.cornerRadius == height / 2,
    glass.frame.size == view.native.bounds.size
  else { return -1 }
  return 1
}

// UIKit's initializer is unavailable on Mac. Bind the same callbacks to our screen.
final class CADisplayLink {
  let link: QuartzCore.CADisplayLink
  init(target: Any, selector: Selector) {
    link = NSScreen.main!.displayLink(target: target, selector: selector)
  }
  func add(to runLoop: RunLoop, forMode mode: RunLoop.Mode) { link.add(to: runLoop, forMode: mode) }
  func invalidate() { link.invalidate() }
}
