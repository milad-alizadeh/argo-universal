package expo.modules.argoconversationlevels

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

// The vectors are `../fixtures/level-vectors.json`: stats reports as the peer gives them, and the levels each one holds. The iOS tests read the same file.
class LevelCoreTest {
  private val vectors = JSONArray(javaClass.classLoader!!.getResource("level-vectors.json")!!.readText())

  private fun statOf(stat: JSONObject): LevelStat {
    val values = stat.getJSONObject("values")

    return LevelStat(stat.getString("type"), values.keys().asSequence().associateWith { values.get(it) })
  }

  private fun statsOf(vector: JSONObject): List<LevelStat> {
    val stats = vector.getJSONArray("stats")

    return (0 until stats.length()).map { statOf(stats.getJSONObject(it)) }
  }

  private fun audio(type: String, level: Double) = LevelStat(type, mapOf("kind" to "audio", "audioLevel" to level))

  /** Stands in for the peer: holds each read until the test answers it. */
  private class Reads {
    val pending = ArrayDeque<(List<LevelStat>?) -> Unit>()
    val emitted = mutableListOf<ConversationLevels>()
    var ended = 0
    val poll = LevelPoll({ answer -> pending.addLast(answer) }, { levels -> emitted.add(levels) }, { ended += 1 })
  }

  @Test
  fun benchmarkEmitsSilenceOrTheSteppedVoice() {
    assertEquals(ConversationLevels.silent, LevelCore.benchmarkLevels(false, 0.5))
    assertEquals(ConversationLevels(0.0, 0.5), LevelCore.benchmarkLevels(true, 0.0))
    assertEquals(0.8236067977, LevelCore.benchmarkLevels(true, 0.5).output, 1e-9)
  }

  @Test
  fun readsTheLevelsOfEachReport() {
    assertTrue(vectors.length() > 0)

    for (index in 0 until vectors.length()) {
      val vector = vectors.getJSONObject(index)
      val levels = vector.getJSONObject("levels")
      val expected = ConversationLevels(levels.getDouble("input"), levels.getDouble("output"))

      assertEquals(vector.getString("name"), expected, LevelCore.levelsOf(statsOf(vector)))
    }
  }

  // libwebrtc measures the voice after the person's volume, so the glow undoes it to follow the voice as it arrives.
  @Test
  fun theVoiceReadsAsItArrivesAtAnyVolume() {
    assertEquals(0.5, LevelCore.voiceBeforeVolume(0.23, 0.46), 1e-9)
    assertEquals(0.23, LevelCore.voiceBeforeVolume(0.23, 1.0), 1e-9)
    assertEquals(1.0, LevelCore.voiceBeforeVolume(0.6, 0.46), 0.0)
  }

  @Test
  fun aVeryQuietVolumeIsUndoneOnlyToATenth() {
    assertEquals(0.04, LevelCore.voiceBeforeVolume(0.004, 0.01), 1e-9)
  }

  @Test
  fun aSilencedVoiceReadsAsSilence() {
    assertEquals(0.0, LevelCore.voiceBeforeVolume(0.0, 0.0), 0.0)
    assertEquals(0.0, LevelCore.voiceBeforeVolume(0.2, -1.0), 0.0)
  }

  @Test
  fun routesToSpeakerOnlyWithoutExternalHeadset() {
    assertEquals(true, LevelCore.shouldRouteToSpeaker(setOf(1, 2)))
    assertEquals(false, LevelCore.shouldRouteToSpeaker(setOf(2, 3)))
    assertEquals(false, LevelCore.shouldRouteToSpeaker(setOf(2, 7)))
    assertEquals(false, LevelCore.shouldRouteToSpeaker(setOf(2, 26)))
  }

  @Test
  fun aLevelThatIsNotFiniteReadsAsSilence() {
    val stats = listOf(audio("media-source", Double.NaN), audio("inbound-rtp", Double.POSITIVE_INFINITY))

    assertEquals(ConversationLevels.silent, LevelCore.levelsOf(stats))
  }

  @Test
  fun eachTickEmitsTheLevelsItRead() {
    val reads = Reads()

    reads.poll.tick()
    reads.pending.removeFirst()(listOf(audio("media-source", 0.04), audio("inbound-rtp", 0.16)))

    assertEquals(listOf(ConversationLevels(0.04, 0.16)), reads.emitted)
  }

  @Test
  fun aTickWaitsForTheReadBeforeIt() {
    val reads = Reads()

    reads.poll.tick()
    reads.poll.tick()
    assertEquals(1, reads.pending.size)

    reads.pending.removeFirst()(emptyList())
    reads.poll.tick()
    assertEquals(1, reads.pending.size)
  }

  @Test
  fun stoppingRestsTheLevelsAndDropsALateRead() {
    val reads = Reads()

    reads.poll.tick()
    reads.poll.stop()
    reads.pending.removeFirst()(listOf(audio("media-source", 0.5)))
    reads.poll.tick()

    assertEquals(listOf(ConversationLevels.silent), reads.emitted)
    assertTrue(reads.pending.isEmpty())
    assertEquals(1, reads.ended)
  }

  @Test
  fun aConnectionThatIsGoneEndsThePoll() {
    val reads = Reads()

    reads.poll.tick()
    reads.pending.removeFirst()(null)
    reads.poll.tick()
    reads.poll.stop()

    assertEquals(listOf(ConversationLevels.silent), reads.emitted)
    assertTrue(reads.pending.isEmpty())
    assertEquals(1, reads.ended)
  }
}
