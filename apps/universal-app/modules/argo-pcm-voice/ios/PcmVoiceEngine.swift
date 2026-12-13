import AVFoundation
import os

/// One Grok voice call's audio on the phone: the microphone captured with the system's echo cancellation and sent as
/// 100 ms PCM chunks, and the voice's PCM played on the same engine, so the cancellation hears what it plays.
/// Everything but the tap runs on `queue`, the module's serial queue; the tap reads only what `state` guards.
final class PcmVoiceEngine {
  typealias Chunk = (_ audio: String, _ level: Double) -> Void

  private struct Capture {
    var muted = false
    var chunker: PcmChunker
    var converter: AVAudioConverter?
  }

  private let engine = AVAudioEngine()
  private let player = AVAudioPlayerNode()
  private let format: AVAudioFormat
  private let queue: DispatchQueue
  private let onChunk: Chunk
  private let state: OSAllocatedUnfairLock<Capture>
  private var observers: [NSObjectProtocol] = []
  private var stopped = false

  init(sampleRate: Double, queue: DispatchQueue, onChunk: @escaping Chunk) throws {
    guard let format = AVAudioFormat(
      commonFormat: .pcmFormatFloat32, sampleRate: sampleRate, channels: 1, interleaved: false)
    else { throw PcmVoiceError.format }
    self.format = format
    self.queue = queue
    self.onChunk = onChunk
    state = OSAllocatedUnfairLock(
      initialState: Capture(chunker: PcmChunker(size: PcmCore.chunkSamples(sampleRate: sampleRate))))

    try Self.configureSession()
    try engine.inputNode.setVoiceProcessingEnabled(true)
    engine.attach(player)
    engine.connect(player, to: engine.mainMixerNode, format: format)
    try run()
    observe()
  }

  var muted: Bool {
    get { state.withLock { $0.muted } }
    set { state.withLock { $0.muted = newValue } }
  }

  /// Can be above 1, which a player node's volume cannot, so it scales the samples and clips them at full scale.
  var volume: Float = 1

  /// Queues a delta after what is already queued and returns how loud it is before the volume.
  func play(_ base64: String) -> Double {
    let samples = PcmCore.decode(base64)
    guard !samples.isEmpty,
      let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(samples.count)),
      let channel = buffer.floatChannelData?[0]
    else { return 0 }
    buffer.frameLength = AVAudioFrameCount(samples.count)
    for (index, sample) in samples.enumerated() { channel[index] = min(max(sample * volume, -1), 1) }
    player.scheduleBuffer(buffer)
    // A player node raises an exception when it plays on a stopped engine, as it is during an interruption.
    if engine.isRunning, !player.isPlaying { player.play() }
    return PcmCore.rms(samples)
  }

  /// The person spoke over the voice: what is queued is dropped.
  func clear() {
    player.stop()
    if engine.isRunning { player.play() }
  }

  /// The call's audio session is let go by the phone's audio hold, not here, so a cue still ringing keeps playing.
  func stop() {
    stopped = true
    for observer in observers { NotificationCenter.default.removeObserver(observer) }
    observers.removeAll()
    engine.inputNode.removeTap(onBus: 0)
    player.stop()
    engine.stop()
  }

  private static func configureSession() throws {
    let session = AVAudioSession.sharedInstance()
    #if compiler(>=6.2)
      let bluetooth: AVAudioSession.CategoryOptions = .allowBluetoothHFP
    #else
      let bluetooth: AVAudioSession.CategoryOptions = .allowBluetooth
    #endif
    try session.setCategory(.playAndRecord, mode: .voiceChat, options: [.defaultToSpeaker, bluetooth])
    // iOS mutes haptics while the session records, and a call records the whole time it runs.
    try? session.setAllowHapticsAndSystemSoundsDuringRecording(true)
    try session.setActive(true)
  }

  // The input's format can change with the route, so the tap and its converter are made again each time it runs.
  private func run() throws {
    let input = engine.inputNode
    let captured = input.outputFormat(forBus: 0)
    let converter = AVAudioConverter(from: captured, to: format)
    input.removeTap(onBus: 0)
    state.withLock { held in
      held.converter = converter
      held.chunker.reset()
    }
    input.installTap(onBus: 0, bufferSize: AVAudioFrameCount(captured.sampleRate / 10), format: captured) {
      [weak self] buffer, _ in self?.capture(buffer)
    }
    engine.prepare()
    try engine.start()
    player.play()
  }

  private func capture(_ buffer: AVAudioPCMBuffer) {
    let chunks = state.withLock { held -> [[Float]] in
      guard let converter = held.converter else { return [] }
      let samples = Self.converted(buffer, by: converter, to: format)
      return samples.isEmpty ? [] : held.chunker.append(samples, muted: held.muted)
    }
    for chunk in chunks { onChunk(PcmCore.encode(chunk), PcmCore.rms(chunk)) }
  }

  private static func converted(
    _ buffer: AVAudioPCMBuffer, by converter: AVAudioConverter, to format: AVAudioFormat
  ) -> [Float] {
    let ratio = format.sampleRate / buffer.format.sampleRate
    let capacity = AVAudioFrameCount((Double(buffer.frameLength) * ratio).rounded(.up)) + 1
    guard let output = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: capacity) else { return [] }
    var given = false
    var error: NSError?
    converter.convert(to: output, error: &error) { _, status in
      if given {
        status.pointee = .noDataNow
        return nil
      }
      given = true
      status.pointee = .haveData
      return buffer
    }
    guard error == nil, let channel = output.floatChannelData?[0] else { return [] }
    return Array(UnsafeBufferPointer(start: channel, count: Int(output.frameLength)))
  }

  // A route change or an interruption stops the engine; it starts again where the call left off, on the queue.
  private func observe() {
    let center = NotificationCenter.default
    observers.append(
      center.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: nil) {
        [weak self] _ in self?.queue.async { self?.restart() }
      })
    observers.append(
      center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: nil) {
        [weak self] note in
        let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
        if raw == AVAudioSession.InterruptionType.ended.rawValue { self?.queue.async { self?.restart() } }
      })
  }

  private func restart() {
    guard !stopped else { return }
    do {
      try AVAudioSession.sharedInstance().setActive(true)
      try run()
    } catch {
      os_log("Grok voice could not restart its audio: %{public}@", error.localizedDescription)
    }
  }
}

enum PcmVoiceError: Error {
  case format
}
