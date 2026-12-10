import AVFoundation
import os

/// One Grok voice call's audio on the phone: the microphone captured with the system's echo cancellation and sent as
/// 100 ms PCM chunks, and the voice's PCM played on the same engine, so the cancellation hears what it plays.
final class PcmVoiceEngine {
  typealias Chunk = (_ audio: String, _ level: Double) -> Void

  private let engine = AVAudioEngine()
  private let player = AVAudioPlayerNode()
  private let format: AVAudioFormat
  private let onChunk: Chunk
  private let state: OSAllocatedUnfairLock<(muted: Bool, chunker: PcmChunker)>
  private var converter: AVAudioConverter?
  private var observers: [NSObjectProtocol] = []

  init(sampleRate: Double, onChunk: @escaping Chunk) throws {
    guard let format = AVAudioFormat(
      commonFormat: .pcmFormatFloat32, sampleRate: sampleRate, channels: 1, interleaved: false)
    else { throw PcmVoiceError.format }
    self.format = format
    self.onChunk = onChunk
    state = OSAllocatedUnfairLock(
      initialState: (false, PcmChunker(size: PcmCore.chunkSamples(sampleRate: sampleRate))))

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

  var volume: Float {
    get { player.volume }
    set { player.volume = newValue }
  }

  /// Queues a delta after what is already queued and returns how loud it is.
  func play(_ base64: String) -> Double {
    let samples = PcmCore.decode(base64)
    guard !samples.isEmpty,
      let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(samples.count)),
      let channel = buffer.floatChannelData?[0]
    else { return 0 }
    buffer.frameLength = AVAudioFrameCount(samples.count)
    samples.withUnsafeBufferPointer { channel.update(from: $0.baseAddress!, count: samples.count) }
    player.scheduleBuffer(buffer)
    if !player.isPlaying { player.play() }
    return PcmCore.rms(samples)
  }

  /// The person spoke over the voice: what is queued is dropped.
  func clear() {
    player.stop()
    player.play()
  }

  func stop() {
    for observer in observers { NotificationCenter.default.removeObserver(observer) }
    observers.removeAll()
    engine.inputNode.removeTap(onBus: 0)
    player.stop()
    engine.stop()
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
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
    converter = AVAudioConverter(from: captured, to: format)
    input.removeTap(onBus: 0)
    input.installTap(onBus: 0, bufferSize: AVAudioFrameCount(captured.sampleRate / 10), format: captured) {
      [weak self] buffer, _ in self?.capture(buffer)
    }
    state.withLock { $0.chunker.reset() }
    engine.prepare()
    try engine.start()
    player.play()
  }

  private func capture(_ buffer: AVAudioPCMBuffer) {
    let samples = converted(buffer)
    guard !samples.isEmpty else { return }
    let chunks = state.withLock { held in held.chunker.append(samples, muted: held.muted) }
    for chunk in chunks { onChunk(PcmCore.encode(chunk), PcmCore.rms(chunk)) }
  }

  private func converted(_ buffer: AVAudioPCMBuffer) -> [Float] {
    guard let converter else { return [] }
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

  // A route change or an interruption stops the engine; it starts again where the call left off.
  private func observe() {
    let center = NotificationCenter.default
    observers.append(
      center.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main) {
        [weak self] _ in self?.restart()
      })
    observers.append(
      center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) {
        [weak self] note in
        let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
        if raw == AVAudioSession.InterruptionType.ended.rawValue { self?.restart() }
      })
  }

  private func restart() {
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
  case refused
}
