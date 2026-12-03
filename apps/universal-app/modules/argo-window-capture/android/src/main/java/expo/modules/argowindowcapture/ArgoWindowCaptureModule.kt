package expo.modules.argowindowcapture

import android.app.Activity
import android.graphics.Bitmap
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.view.PixelCopy
import android.view.WindowManager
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
      if (activity == null || !canCapture(activity)) {
        promise.resolve(null)
      } else {
        captureWindow(activity, promise)
      }
    }.runOnQueue(Queues.MAIN)
  }

  private fun canCapture(activity: Activity): Boolean {
    val window = activity.window
    val secure = window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE
    return appContext.currentActivity === activity &&
      !activity.isFinishing && !activity.isDestroyed &&
      window.decorView.hasWindowFocus() && secure == 0
  }

  private fun captureWindow(activity: Activity, promise: Promise) {
    val window = activity.window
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
          val image = if (result == PixelCopy.SUCCESS && canCapture(activity)) encode(bitmap) else null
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
