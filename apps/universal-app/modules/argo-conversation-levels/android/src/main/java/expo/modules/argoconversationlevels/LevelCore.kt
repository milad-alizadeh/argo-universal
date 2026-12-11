package expo.modules.argoconversationlevels

/** How loud the microphone and the voice are, as the peer's stats give them: linear, from 0 to 1. */
data class ConversationLevels(val input: Double, val output: Double) {
  companion object {
    val silent = ConversationLevels(0.0, 0.0)
  }
}

/** One stat of a peer's report, reduced to what a level needs. */
class LevelStat(val type: String, val values: Map<String, Any?>)

/** The level path with no Expo and no WebRTC in it, so it runs on the JVM (`LevelCoreTest`). The iOS twin is `ios/LevelCore.swift`. */
object LevelCore {
  fun benchmarkLevels(speaking: Boolean, time: Double): ConversationLevels {
    val output = if (speaking) 0.5 + 0.4 * kotlin.math.sin(2 * Math.PI * 0.7 * time) else 0.0
    return ConversationLevels(0.0, output)
  }

  /** The sent microphone's level is the audio `media-source` stat's; the received voice's is the audio `inbound-rtp` stat's. */
  fun levelsOf(stats: List<LevelStat>): ConversationLevels {
    var levels = ConversationLevels.silent

    for (stat in stats.filter(::isAudio)) {
      if (stat.type == "media-source") levels = levels.copy(input = levelOf(stat))
      if (stat.type == "inbound-rtp") levels = levels.copy(output = levelOf(stat))
    }
    return levels
  }

  /**
   * The voice's level as it arrives. libwebrtc measures a received voice after the volume the person chose, so a quiet volume would hold the
   * glow still while the voice speaks; the glow follows the voice itself, as the web's meter does. A silenced voice reads as silence, and a
   * volume under a tenth is undone only that far, so its noise never reads as a loud voice.
   */
  fun voiceBeforeVolume(measured: Double, volume: Double): Double =
    if (volume > 0) minOf(1.0, measured / maxOf(volume, QUIETEST_UNDONE_VOLUME)) else 0.0

  private const val QUIETEST_UNDONE_VOLUME = 0.1

  // Android AudioDeviceInfo.TYPE_* values for external headsets and Bluetooth outputs.
  private val EXTERNAL_HEADSET_TYPES = setOf(3, 4, 7, 22, 26)

  /**
   * True when no external wired, USB, or Bluetooth headset is present in `availableDeviceTypes`, so a phone
   * Conversation should route to the built-in loudspeaker rather than the earpiece.
   */
  fun shouldRouteToSpeaker(availableDeviceTypes: Set<Int>): Boolean =
    availableDeviceTypes.none { it in EXTERNAL_HEADSET_TYPES }

  private fun isAudio(stat: LevelStat) = stat.values["kind"] == "audio" || stat.values["mediaType"] == "audio"

  private fun levelOf(stat: LevelStat): Double {
    val level = (stat.values["audioLevel"] as? Number)?.toDouble() ?: return 0.0

    return if (level.isFinite()) level else 0.0
  }
}

/**
 * One poll of a peer's levels: a read at a time, and nothing after it ends but silence. It ends when it is stopped or when a read finds the
 * connection gone. Not thread-safe; its owner keeps every call on one thread.
 *
 * `read` answers null when the connection is gone; `ended` is called once, when the poll stops for either reason.
 */
class LevelPoll(
  private val read: (answer: (List<LevelStat>?) -> Unit) -> Unit,
  private val emit: (ConversationLevels) -> Unit,
  private val ended: () -> Unit,
) {
  private var reading = false
  private var stopped = false

  /** Reads the levels unless the read before it is still out. */
  fun tick() {
    if (stopped || reading) return
    reading = true
    read { stats ->
      reading = false
      if (stopped) return@read
      if (stats == null) return@read stop()
      emit(LevelCore.levelsOf(stats))
    }
  }

  /** Rests the levels; a read still out is dropped when it answers. */
  fun stop() {
    if (stopped) return
    stopped = true
    emit(ConversationLevels.silent)
    ended()
  }
}
