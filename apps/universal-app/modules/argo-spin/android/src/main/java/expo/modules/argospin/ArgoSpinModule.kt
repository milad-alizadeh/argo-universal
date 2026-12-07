package expo.modules.argospin

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class ArgoSpinModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ArgoSpin")

    View(ArgoSpinView::class) {
      Prop("spinning") { view: ArgoSpinView, spinning: Boolean -> view.setSpinning(spinning) }
      Prop("period") { view: ArgoSpinView, period: Double -> view.setPeriod(period) }
    }
  }
}
