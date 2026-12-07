package expo.modules.argoscreenshare

import android.graphics.Bitmap
import android.media.Image
import android.os.SystemClock
import android.util.Base64
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer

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

  // The rows of the kept frame without the plane's padding, reused like the Bitmap.
  private var rows: ByteBuffer? = null

  // Copies row by row: a plane's rows may be padded, and its last row may stop at the image's own width.
  @Synchronized
  fun keep(image: Image) {
    val now = SystemClock.elapsedRealtime()
    if (now - keptAt < KEEP_INTERVAL_MS) return
    keptAt = now

    val plane = image.planes[0]
    val width = image.width
    val height = image.height
    val target = bitmap?.takeIf { it.width == width && it.height == height }
      ?: Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).also {
        bitmap?.recycle()
        bitmap = it
      }
    val rowBytes = width * plane.pixelStride
    val packed = rows?.takeIf { it.capacity() == rowBytes * height }
      ?: ByteBuffer.allocate(rowBytes * height).also { rows = it }
    packed.clear()
    val source = plane.buffer

    for (row in 0 until height) {
      source.position(row * plane.rowStride)
      val slice = source.slice()
      slice.limit(rowBytes)
      packed.put(slice)
    }

    packed.rewind()
    target.copyPixelsFromBuffer(packed)
  }

  @Synchronized
  fun jpeg(): String? {
    val frame = bitmap ?: return null
    val bytes = ByteArrayOutputStream()
    frame.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, bytes)
    return Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP)
  }

  @Synchronized
  fun clear() {
    bitmap?.recycle()
    bitmap = null
    rows = null
    keptAt = 0L
  }
}
