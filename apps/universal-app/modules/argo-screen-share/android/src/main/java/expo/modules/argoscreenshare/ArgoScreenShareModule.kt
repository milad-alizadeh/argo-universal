package expo.modules.argoscreenshare

import android.app.Activity
import android.media.projection.MediaProjectionManager
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val CONSENT_REQUEST = 0x5C5

/*
 * A Screen share from an Android phone (ADR-0064, proposed): the system's MediaProjection dialog asks every time, and a
 * foreground service holds the projection while it runs. Nothing runs until the person starts a share.
 */
class ArgoScreenShareModule : Module() {
  private var consent: Promise? = null

  override fun definition() = ModuleDefinition {
    Name("ArgoScreenShare")

    Events("onStopped")

    OnCreate {
      ScreenShareEvents.onEnded = { sendEvent("onStopped") }
    }

    OnDestroy {
      ScreenShareEvents.onEnded = null
      appContext.reactContext?.let { ScreenShareService.stop(it) }
    }

    Function("isAvailable") { true }

    AsyncFunction("start") { promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.resolve(false)
        return@AsyncFunction
      }

      // A dialog that never answered, because its Activity went away, gives way to the new ask.
      consent?.resolve(false)

      val manager = activity.getSystemService(MediaProjectionManager::class.java)
      consent = promise
      activity.startActivityForResult(manager.createScreenCaptureIntent(), CONSENT_REQUEST)
    }.runOnQueue(Queues.MAIN)

    OnActivityResult { activity, payload ->
      if (payload.requestCode != CONSENT_REQUEST) return@OnActivityResult

      val promise = consent ?: return@OnActivityResult
      consent = null
      val data = payload.data
      if (payload.resultCode != Activity.RESULT_OK || data == null) {
        promise.resolve(false)
        return@OnActivityResult
      }

      // A token is good for one projection; the running service swaps its share for the new one.
      ScreenShareService.start(activity, payload.resultCode, data)
      promise.resolve(true)
    }

    AsyncFunction("frame") { -> SharedFrame.jpeg() }

    Function("stop") {
      appContext.reactContext?.let { ScreenShareService.stop(it) }
    }
  }
}
