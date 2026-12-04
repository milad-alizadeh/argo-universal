package expo.modules.argowindowcapture

import android.app.Activity
import android.graphics.Bitmap
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.view.PixelCopy
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.view.WindowManager
import com.facebook.react.views.modal.ReactModalHostView
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.ByteArrayOutputStream
import kotlin.math.roundToInt

class ArgoWindowCaptureModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ArgoWindowCapture")

    AsyncFunction("capture") { promise: Promise ->
      val activity = appContext.currentActivity
      val window = activity?.let(::focusedArgoWindow)
      if (activity == null || window == null || !canCapture(window)) {
        promise.resolve(null)
      } else {
        captureWindow(activity, window, promise)
      }
    }.runOnQueue(Queues.MAIN)
  }

  private fun focusedArgoWindow(activity: Activity): Window? {
    if (appContext.currentActivity !== activity || activity.isFinishing || activity.isDestroyed) return null

    val window = activity.window
    if (window.decorView.hasWindowFocus()) return window
    return focusedModal(window.decorView)
  }

  private fun focusedModal(view: View): Window? {
    if (view is ReactModalHostView) {
      val window = view.dialog?.window
      if (window != null) {
        if (window.decorView.hasWindowFocus()) return window
        focusedModal(window.decorView)?.let { return it }
      }
    }

    if (view is ViewGroup) {
      for (index in 0 until view.childCount) {
        focusedModal(view.getChildAt(index))?.let { return it }
      }
    }

    return null
  }

  private fun canCapture(window: Window): Boolean =
    (window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE) == 0

  private fun captureWindow(activity: Activity, window: Window, promise: Promise) {
    val decor = window.decorView
    if (decor.width <= 0 || decor.height <= 0) {
      promise.resolve(null)
      return
    }

    val scale = minOf(1.0, 1280.0 / maxOf(decor.width, decor.height))
    val bitmap = Bitmap.createBitmap(
      (decor.width * scale).roundToInt().coerceAtLeast(1),
      (decor.height * scale).roundToInt().coerceAtLeast(1),
      Bitmap.Config.ARGB_8888,
    )

    try {
      PixelCopy.request(window, bitmap, { result ->
        try {
          val image = if (result == PixelCopy.SUCCESS && focusedArgoWindow(activity) === window && canCapture(window)) encode(bitmap) else null
          promise.resolve(image)
        } finally {
          bitmap.recycle()
        }
      }, Handler(Looper.getMainLooper()))
    } catch (_: IllegalArgumentException) {
      bitmap.recycle()
      promise.resolve(null)
    }
  }

  private fun encode(bitmap: Bitmap): String? {
    val bytes = ByteArrayOutputStream()
    if (!bitmap.compress(Bitmap.CompressFormat.JPEG, 75, bytes)) return null
    return Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP)
  }
}
