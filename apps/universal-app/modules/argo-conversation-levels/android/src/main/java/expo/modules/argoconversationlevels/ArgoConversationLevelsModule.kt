package expo.modules.argoconversationlevels

import android.content.Context
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Trace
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
private const val BENCHMARK_PEER = -1

private class WebRTCModuleMissingException :
  CodedException("react-native-webrtc's module was not found, so there is no peer connection to read.")

/** The peer connection being read and how to stop its timer. */
private class Reading(val peer: Int, val stop: () -> Unit)

// The voice's volume is what the person chose for the voice, which libwebrtc folds into the voice's level.
private data class Snapshot(val levels: ConversationLevels, val microphoneMuted: Boolean, val voiceVolume: Double) {
  val input get() = if (microphoneMuted) 0.0 else levels.input
  val output get() = LevelCore.voiceBeforeVolume(levels.output, voiceVolume)
}

/** Reads a Conversation's levels from the native peer connection for VoiceGlow. */
class ArgoConversationLevelsModule : Module() {
  // Every call on the poll happens on this one thread.
  private val thread = Executors.newSingleThreadScheduledExecutor()

  // The Compose glow reads this snapshot on the main thread.
  @Volatile
  private var latest = Snapshot(ConversationLevels.silent, false, 1.0)

  fun readGlowLevel(): Float {
    val snapshot = latest
    return maxOf(snapshot.input, snapshot.output).toFloat()
  }

  // One Conversation's levels at a time.
  private var reading: Reading? = null
  private var audioSessionConfigured = false

  // Run the callback on the UI runtime without Worklet.schedule's asynchronous argument lifetime issue.
  private val main = Handler(Looper.getMainLooper())

  private fun benchmarkMode(): String? =
    when (val mode = appContext.currentActivity?.intent?.getStringExtra("ArgoVoiceGlowBenchmark")) {
      "resting", "silent", "speaking" -> mode
      else -> null
    }

  override fun definition() = ModuleDefinition {
    Name("ArgoConversationLevels")

    Function("benchmarkMode") { benchmarkMode() }

    Function("benchmarkColdMount") {
      benchmarkMode() != null &&
        appContext.currentActivity?.intent?.getBooleanExtra("ArgoVoiceGlowColdMount", false) == true
    }

    Function("benchmarkMountRequested") {
      Trace.beginSection("ArgoVoiceGlowMount")
      Trace.endSection()
    }

    // Routes phone Conversation audio to the built-in speaker when no wired or Bluetooth headset is connected.
    Function("configureConversationAudioSession") {
      configureAudioSession()
    }

    // `peerConnectionId` is the id react-native-webrtc keeps the connection under.
    Function("start") { peerConnectionId: Int, microphoneMuted: Boolean ->
      start(peerConnectionId, microphoneMuted)
    }

    Function("startWithBands") { peerConnectionId: Int, microphoneMuted: Boolean, onLevels: Worklet ->
      val runtime = appContext.uiRuntime
      start(peerConnectionId, microphoneMuted) { input, output ->
        main.post { onLevels.execute(runtime, input, output) }
      }
    }

    Function("setMicrophoneMuted") { peerConnectionId: Int, muted: Boolean ->
      thread.execute {
        if (reading?.peer == peerConnectionId) latest = latest.copy(microphoneMuted = muted)
      }
    }

    Function("setVoiceVolume") { peerConnectionId: Int, volume: Double ->
      thread.execute {
        if (reading?.peer == peerConnectionId) latest = latest.copy(voiceVolume = volume)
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

  private fun start(
    peerConnectionId: Int,
    microphoneMuted: Boolean,
    publish: ((Double, Double) -> Unit)? = null,
  ) {
    val emit: (ConversationLevels) -> Unit = { levels ->
      val snapshot = latest.copy(levels = levels)
      latest = snapshot
      publish?.invoke(snapshot.input, snapshot.output)
    }
    if (peerConnectionId == BENCHMARK_PEER) {
      val mode = benchmarkMode()
      if (mode == "silent" || mode == "speaking") {
        thread.execute {
          resetReading(microphoneMuted)
          startBenchmark(mode == "speaking", emit)
        }
      }
    } else {
      val react = appContext.reactContext as? ReactContext
      val webRTC = react?.getNativeModule(WebRTCModule::class.java) ?: throw WebRTCModuleMissingException()
      thread.execute {
        resetReading(microphoneMuted)
        startReading(peerConnectionId, webRTC, emit)
      }
    }
  }

  // A new reading starts at full volume; the voice's playback sets its own once the voice arrives, after the offer.
  private fun resetReading(microphoneMuted: Boolean) {
    latest = latest.copy(microphoneMuted = microphoneMuted, voiceVolume = 1.0)
  }

  private fun startBenchmark(speaking: Boolean, emit: (ConversationLevels) -> Unit) {
    stopReading()
    val start = System.nanoTime()
    var previousStep = -1L
    val timer = thread.scheduleAtFixedRate({
      val step = (System.nanoTime() - start) / TimeUnit.MILLISECONDS.toNanos(READ_INTERVAL_MS)
      if (step != previousStep) {
        previousStep = step
        val time = step * READ_INTERVAL_MS / 1000.0
        emit(LevelCore.benchmarkLevels(speaking, time))
      }
    }, 0, READ_INTERVAL_MS, TimeUnit.MILLISECONDS)
    reading = Reading(BENCHMARK_PEER) {
      timer.cancel(false)
      emit(ConversationLevels.silent)
    }
  }

  // Starting another connection's reading ends the one before it.
  private fun startReading(peer: Int, webRTC: WebRTCModule, emit: (ConversationLevels) -> Unit) {
    stopReading()

    lateinit var timer: ScheduledFuture<*>
    val poll = LevelPoll({ answer -> readStats(peer, webRTC) { stats -> thread.execute { answer(stats) } } }, emit, { timer.cancel(false) })

    timer = thread.scheduleAtFixedRate({ poll.tick() }, 0, READ_INTERVAL_MS, TimeUnit.MILLISECONDS)
    reading = Reading(peer, poll::stop)
  }

  private fun configureAudioSession() {
    val audioManager = appContext.reactContext?.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
    audioManager.mode = AudioManager.MODE_IN_COMMUNICATION
    audioSessionConfigured = true

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      configureCommunicationDevice(audioManager)
    } else {
      configureLegacySpeakerphone(audioManager)
    }
  }

  private fun configureCommunicationDevice(audioManager: AudioManager) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
    val devices = audioManager.availableCommunicationDevices
    val types = devices.mapTo(mutableSetOf()) { it.type }
    if (LevelCore.shouldRouteToSpeaker(types)) {
      devices.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }
        ?.let { audioManager.setCommunicationDevice(it) }
    } else {
      audioManager.clearCommunicationDevice()
    }
  }

  @Suppress("DEPRECATION")
  private fun configureLegacySpeakerphone(audioManager: AudioManager) {
    val externalConnected =
      audioManager.isWiredHeadsetOn || audioManager.isBluetoothScoOn || audioManager.isBluetoothA2dpOn
    audioManager.isSpeakerphoneOn = !externalConnected
  }

  private fun releaseAudioSession() {
    if (!audioSessionConfigured) return
    audioSessionConfigured = false
    val audioManager = appContext.reactContext?.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      audioManager.clearCommunicationDevice()
    } else {
      @Suppress("DEPRECATION")
      audioManager.isSpeakerphoneOn = false
    }
    audioManager.mode = AudioManager.MODE_NORMAL
  }

  private fun stopReading() {
    releaseAudioSession()
    reading?.stop?.invoke()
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
