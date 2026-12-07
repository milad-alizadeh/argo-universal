import ExpoModulesCore

public final class ArgoSpinModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ArgoSpin")

    View(ArgoSpinView.self) {
      Prop("spinning") { (view: ArgoSpinView, spinning: Bool) in
        view.setSpinning(spinning)
      }

      Prop("period") { (view: ArgoSpinView, period: Double) in
        view.setPeriod(milliseconds: period)
      }
    }
  }
}
