package expo.modules.argoconversationlevels

import android.os.Handler
import android.os.Looper
import com.facebook.react.bridge.ReactContext
import com.oney.WebRTCModule.WebRTCModule
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.jni.worklets.Worklet
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import org.webrtc.PeerConnection

// libwebrtc updates a level about nine times a second, so reading faster returns the same number.
private const val READ_INTERVAL_MS = 100L

private class WebRTCModuleMissingException :
  CodedException("react-native-webrtc's module was not found, so there is no peer connection to read.")

/** The peer connection being read, its poll and the timer that ticks it. */
private class Reading(val peer: Int, val poll: LevelPoll, val timer: ScheduledFuture<*>)

/**
 * Reads a Conversation's levels with no JavaScript thread in the loop: a native timer asks the peer connection for its stats, and a worklet on the
 * UI runtime takes the microphone's and the voice's level. The iOS twin is `ios/ArgoConversationLevelsModule.swift`.
 */
class ArgoConversationLevelsModule : Module() {
  // Every call on the poll happens on this one thread.
  private val thread = Executors.newSingleThreadScheduledExecutor()

  // The Compose glow reads the same samples as the Band, on the main thread.
  @Volatile
  private var latestLevels = ConversationLevels.silent

  fun readLevels(): ConversationLevels = latestLevels

  // One Conversation's levels at a time.
  private var reading: Reading? = null

  /*
   * The UI runtime runs on the main thread. expo-modules-core 58's `Worklet.schedule` with arguments keeps a reference to a stack variable
   * (`scheduleWithArgs` in its `Worklet.cpp`) and crashes when the worklet runs later, so each reading is posted to the main thread and run
   * there with `execute`, as `@expo/ui` runs its worklets.
   */
  private val main = Handler(Looper.getMainLooper())

  override fun definition() = ModuleDefinition {
    Name("ArgoConversationLevels")

    // `peerConnectionId` is the id react-native-webrtc keeps the connection under; `onLevels(input, output)` runs on the UI runtime.
    Function("start") { peerConnectionId: Int, onLevels: Worklet ->
      val react = appContext.reactContext as? ReactContext
      val webRTC = react?.getNativeModule(WebRTCModule::class.java) ?: throw WebRTCModuleMissingException()
      val runtime = appContext.uiRuntime

      thread.execute {
        startReading(peerConnectionId, webRTC) { levels ->
          latestLevels = levels
          main.post { onLevels.execute(runtime, levels.input, levels.output) }
        }
      }
    }

    // A stop for a connection that is not the one being read leaves the reading alone.
    Function("stop") { peerConnectionId: Int ->
      thread.execute { if (reading?.peer == peerConnectionId) stopReading() }
    }

    OnDestroy {
      thread.execute { stopReading() }
      thread.shutdown()
    }
  }

  // Starting another connection's reading ends the one before it.
  private fun startReading(peer: Int, webRTC: WebRTCModule, emit: (ConversationLevels) -> Unit) {
    stopReading()

    lateinit var timer: ScheduledFuture<*>
    val poll = LevelPoll({ answer -> readStats(peer, webRTC) { stats -> thread.execute { answer(stats) } } }, emit, { timer.cancel(false) })

    timer = thread.scheduleAtFixedRate({ poll.tick() }, 0, READ_INTERVAL_MS, TimeUnit.MILLISECONDS)
    reading = Reading(peer, poll, timer)
  }

  private fun stopReading() {
    reading?.poll?.stop()
    reading = null
  }

  // Answers null when the connection is closed or gone. A closed connection stays with react-native-webrtc until JavaScript lets go of it.
  private fun readStats(peer: Int, webRTC: WebRTCModule, answer: (List<LevelStat>?) -> Unit) {
    webRTC.withPeerConnection(peer) { connection ->
      if (connection == null || connection.signalingState() == PeerConnection.SignalingState.CLOSED) {
        answer(null)
      } else {
        connection.getStats { report -> answer(report.statsMap.values.map { LevelStat(it.type, it.members) }) }
      }
    }
  }
}
