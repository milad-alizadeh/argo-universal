import ExpoModulesCore
import QuartzCore

/*
 * Turns what it holds about its centre, once a `period`, while `spinning`. The turn is a Core Animation rotation, so
 * the render server draws each frame and the App does no work per frame. A worklet that set a rotation every frame
 * kept the main thread busy at the display's rate for each running Session's logo.
 *
 * It turns only while in a window: a native stack takes a covered screen's views out of theirs, and the App's own
 * background pauses Core Animation. Leaving the turn returns it to upright.
 */
public final class ArgoSpinView: ExpoView {
  private static let turnKey = "argo.spin.turn"

  // A slow turn looks the same at 60 frames a second as at ProMotion's 120, for half the drawing.
  private static let frameRates = CAFrameRateRange(minimum: 30, maximum: 60, preferred: 60)

  // One turn every three seconds: a slow mark that something is running, not a loading spinner. The web's
  // `animate-turn` (tooling/uniwind/theme.css) and the Android view keep the same period.
  private static let period: CFTimeInterval = 3

  private var spinning = false

  func setSpinning(_ spinning: Bool) {
    self.spinning = spinning
    update()
  }

  public override func didMoveToWindow() {
    super.didMoveToWindow()
    update()
  }

  private func update() {
    let wanted = spinning && window != nil
    let turning = layer.animation(forKey: Self.turnKey) != nil

    if wanted && !turning { layer.add(turn(), forKey: Self.turnKey) }
    if !wanted && turning { layer.removeAnimation(forKey: Self.turnKey) }
  }

  private func turn() -> CABasicAnimation {
    let turn = CABasicAnimation(keyPath: "transform.rotation.z")

    turn.fromValue = 0
    turn.toValue = 2 * Double.pi
    turn.duration = Self.period
    turn.repeatCount = .infinity
    turn.timingFunction = CAMediaTimingFunction(name: .linear)
    // Core Animation drops a layer's animations when the App goes to the background unless they are kept.
    turn.isRemovedOnCompletion = false
    turn.preferredFrameRateRange = Self.frameRates

    return turn
  }
}
