package expo.modules.argospin

import android.animation.ObjectAnimator
import android.animation.ValueAnimator
import android.content.Context
import android.view.View
import android.view.animation.LinearInterpolator
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

/*
 * Turns what it holds about its centre, once a `period`, while `spinning`. A view animator sets the rotation on the
 * UI thread, so no JavaScript or worklet runs per frame, as one did for each running Session's logo.
 *
 * It turns only while attached and shown, and leaving the turn returns it to upright.
 */
class ArgoSpinView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private var spinning = false

  private val turn = ObjectAnimator.ofFloat(this, View.ROTATION, 0f, fullTurnDegrees).apply {
    duration = periodMilliseconds
    interpolator = LinearInterpolator()
    repeatCount = ValueAnimator.INFINITE
  }

  fun setSpinning(spinning: Boolean) {
    this.spinning = spinning
    update()
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    update()
  }

  override fun onDetachedFromWindow() {
    stop()
    super.onDetachedFromWindow()
  }

  override fun onVisibilityAggregated(isVisible: Boolean) {
    super.onVisibilityAggregated(isVisible)
    update()
  }

  private fun update() {
    val wanted = spinning && isAttachedToWindow && isShown

    if (wanted && !turn.isStarted) turn.start()
    if (!wanted && turn.isStarted) stop()
  }

  private fun stop() {
    turn.cancel()
    rotation = 0f
  }

  private companion object {
    const val fullTurnDegrees = 360f
    // One turn every three seconds, as the iOS view and the web's `animate-turn`.
    const val periodMilliseconds = 3000L
  }
}
