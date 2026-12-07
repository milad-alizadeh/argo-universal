package expo.modules.argoscreenshare

import android.graphics.Bitmap
import android.media.Image
import android.os.SystemClock
import android.util.Base64
import java.io.ByteArrayOutputStream

// One frame a second is all an Agent that thinks in turns needs; the rest are dropped as they arrive.
private const val KEEP_INTERVAL_MS = 1_000L

private const val JPEG_QUALITY = 70

/*
 * The newest frame of a Screen share, in memory on this Device only. One Bitmap is reused for every kept frame and
 * dropped when the share ends; a JPEG is drawn from it only when a request asks.
 */
object SharedFrame {
  private var bitmap: Bitmap? = null
  private var keptAt = 0L

  // The frame's own width; a row may be padded wider than the image.
  private var cropWidth = 0

  @Synchronized
  fun keep(image: Image) {
    val now = SystemClock.elapsedRealtime()
    if (now - keptAt < KEEP_INTERVAL_MS) return
    keptAt = now

    val plane = image.planes[0]
    val rowWidth = plane.rowStride / plane.pixelStride
    val target = bitmap?.takeIf { it.width == rowWidth && it.height == image.height }
      ?: Bitmap.createBitmap(rowWidth, image.height, Bitmap.Config.ARGB_8888).also {
        bitmap?.recycle()
        bitmap = it
      }
    plane.buffer.rewind()
    target.copyPixelsFromBuffer(plane.buffer)
    cropWidth = image.width
  }

  @Synchronized
  fun jpeg(): String? {
    val source = bitmap ?: return null
    val frame = if (cropWidth in 1 until source.width) Bitmap.createBitmap(source, 0, 0, cropWidth, source.height) else source
    val bytes = ByteArrayOutputStream()
    frame.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, bytes)
    if (frame !== source) frame.recycle()
    return Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP)
  }

  @Synchronized
  fun clear() {
    bitmap?.recycle()
    bitmap = null
    keptAt = 0L
    cropWidth = 0
  }
}
