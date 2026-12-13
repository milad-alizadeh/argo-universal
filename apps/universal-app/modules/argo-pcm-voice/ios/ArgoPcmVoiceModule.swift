import AVFoundation
import ExpoModulesCore

final class MicrophoneRefusedException: Exception, @unchecked Sendable {
  override var reason: String { "Microphone access is needed to talk." }
}

/// Grok voice's audio on a phone. JavaScript carries the chunks on the call's data channel; this end captures and plays.
public final class ArgoPcmVoiceModule: Module {
  private let queue = DispatchQueue(label: "dev.argo.pcm-voice")
  private var voice: PcmVoiceEngine?

  public func definition() -> ModuleDefinition {
    Name("ArgoPcmVoice")

    Events("pcmChunk")

    // Opens the microphone and the voice at this rate. A call that is open is let go first.
    AsyncFunction("open") { [weak self] (sampleRate: Double) async throws in
      guard await AVAudioApplication.requestRecordPermission() else { throw MicrophoneRefusedException() }
      guard let self else { return }
      try self.queue.sync {
        self.release()
        self.voice = try PcmVoiceEngine(sampleRate: sampleRate, queue: self.queue) { [weak self] audio, level in
          self?.sendEvent("pcmChunk", ["audio": audio, "level": level])
        }
      }
    }

    Function("play") { (audio: String) -> Double in
      self.queue.sync { self.voice?.play(audio) ?? 0 }
    }

    Function("clear") { self.queue.sync { self.voice?.clear() } }

    Function("setMuted") { (muted: Bool) in self.queue.sync { self.voice?.muted = muted } }

    Function("setVolume") { (volume: Double) in self.queue.sync { self.voice?.volume = Float(volume) } }

    Function("stop") { self.queue.sync { self.release() } }

    OnDestroy { self.queue.sync { self.release() } }
  }

  // Runs on the queue.
  private func release() {
    voice?.stop()
    voice = nil
  }
}
