package expo.modules.argoscreenshare

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.util.DisplayMetrics
import android.view.WindowManager
import kotlin.math.max
import kotlin.math.roundToInt

private const val CHANNEL_ID = "screen-share"
private const val NOTIFICATION_ID = 0x5C5
private const val FRAME_LONG_SIDE = 1280

const val EXTRA_RESULT_CODE = "resultCode"
const val EXTRA_RESULT_DATA = "resultData"

/*
 * The foreground service Android requires while a MediaProjection runs. It holds the projection, a virtual display at
 * most 1,280 px on its long side and an ImageReader that keeps the newest frame; it ends when the person stops the
 * share, from Argo or the status bar chip, or the screen locks, which ends every projection. The display keeps the
 * orientation the share started in.
 */
class ScreenShareService : Service() {
  private var projection: MediaProjection? = null
  private var display: VirtualDisplay? = null
  private var reader: ImageReader? = null
  private var thread: HandlerThread? = null

  // The system or the person ended the share; Argo's own stop unregisters it first, so it never reports itself.
  private val ended = object : MediaProjection.Callback() {
    override fun onStop() {
      ScreenShareEvents.ended()
      stopSelf()
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    // Android requires startForeground soon after startForegroundService, even for a start that goes nowhere.
    startInForeground()
    val data = intent?.let { resultData(it) }
    val code = intent?.getIntExtra(EXTRA_RESULT_CODE, 0) ?: 0
    if (data == null) {
      stopSelf()
      return START_NOT_STICKY
    }

    // A new consent replaces a running share in this same service, so nothing of the old one outlives it.
    release()
    val manager = getSystemService(MediaProjectionManager::class.java)
    val next = manager.getMediaProjection(code, data)
    if (next == null) {
      ScreenShareEvents.ended()
      stopSelf()
      return START_NOT_STICKY
    }

    projection = next
    capture(next)
    return START_NOT_STICKY
  }

  private fun resultData(intent: Intent): Intent? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      intent.getParcelableExtra(EXTRA_RESULT_DATA, Intent::class.java)
    } else {
      @Suppress("DEPRECATION")
      intent.getParcelableExtra(EXTRA_RESULT_DATA)
    }

  private fun capture(next: MediaProjection) {
    val handlerThread = HandlerThread("argo-screen-share").also { it.start() }
    val handler = Handler(handlerThread.looper)
    thread = handlerThread

    next.registerCallback(ended, handler)

    val metrics = screenMetrics()
    val scale = minOf(1f, FRAME_LONG_SIDE.toFloat() / max(metrics.widthPixels, metrics.heightPixels))
    val width = (metrics.widthPixels * scale).roundToInt()
    val height = (metrics.heightPixels * scale).roundToInt()
    val imageReader = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 2)
    imageReader.setOnImageAvailableListener({ source ->
      source.acquireLatestImage()?.use { SharedFrame.keep(it) }
    }, handler)
    reader = imageReader

    display = next.createVirtualDisplay(
      "argo-screen-share",
      width,
      height,
      metrics.densityDpi,
      DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
      imageReader.surface,
      null,
      handler,
    )
  }

  private fun screenMetrics(): DisplayMetrics {
    val metrics = DisplayMetrics()
    val windows = getSystemService(WindowManager::class.java)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      val bounds = windows.maximumWindowMetrics.bounds
      metrics.widthPixels = bounds.width()
      metrics.heightPixels = bounds.height()
      metrics.densityDpi = resources.configuration.densityDpi
    } else {
      @Suppress("DEPRECATION")
      windows.defaultDisplay.getRealMetrics(metrics)
    }
    return metrics
  }

  // Android requires the notification while the projection runs; the system's own chip shows beside it.
  private fun startInForeground() {
    val notifications = getSystemService(NotificationManager::class.java)
    notifications.createNotificationChannel(
      NotificationChannel(CHANNEL_ID, "Screen sharing", NotificationManager.IMPORTANCE_LOW),
    )
    val notification = Notification.Builder(this, CHANNEL_ID)
      .setContentTitle("Sharing your screen")
      .setContentText("The Agent sees the newest picture when it asks.")
      .setSmallIcon(android.R.drawable.ic_menu_view)
      .setOngoing(true)
      .build()

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION)
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
  }

  override fun onDestroy() {
    release()
    super.onDestroy()
  }

  private fun release() {
    display?.release()
    reader?.close()
    projection?.unregisterCallback(ended)
    projection?.stop()
    thread?.quitSafely()
    display = null
    reader = null
    projection = null
    thread = null
    SharedFrame.clear()
  }

  companion object {
    fun start(context: Context, resultCode: Int, data: Intent) {
      val intent = Intent(context, ScreenShareService::class.java)
        .putExtra(EXTRA_RESULT_CODE, resultCode)
        .putExtra(EXTRA_RESULT_DATA, data)
      context.startForegroundService(intent)
    }

    fun stop(context: Context) {
      context.stopService(Intent(context, ScreenShareService::class.java))
    }
  }
}

// What the service tells the module: the share ended without Argo stopping it.
object ScreenShareEvents {
  var onEnded: (() -> Unit)? = null

  fun ended() {
    onEnded?.invoke()
  }
}
