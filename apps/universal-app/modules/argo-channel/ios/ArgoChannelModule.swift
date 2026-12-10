import ExpoModulesCore
import Network

struct OpenRecord: Record {
  @Field var url: String = ""
  @Field var timeoutMs: Double = 0
  @Field var headers: [String: String] = [:]
}

struct HandOverRecord: Record {
  @Field var sendKey: String = ""
  @Field var sendRecords: Double = 0
  @Field var receiveKey: String = ""
  @Field var receiveRecords: Double = 0
  @Field var upgrade: String = ""
  @Field var accept: String = ""
  @Field var compression: Bool = false
}

/// One socket the module owns. Before the hand-over its bytes go to JavaScript as base64 for the handshake; after it, `session` opens every record and only finished message strings leave.
private final class Channel {
  let socket: ChannelSocket
  private let lock = NSLock()
  private var session: ChannelSession?
  private var closed = false
  private let emit: ([String: Any]) -> Void

  init(socket: ChannelSocket, emit: @escaping ([String: Any]) -> Void) {
    self.socket = socket
    self.emit = emit
  }

  func event(_ event: [String: Any]) {
    emit(event)
  }

  /// The channel ended, however it did; JavaScript hears of it once, so the Server's close frame and the socket's own close do not both reach it.
  func ended(code: Int, reason: String, error: String?) {
    lock.lock()
    let first = !closed
    closed = true
    lock.unlock()
    guard first else { return }
    var event: [String: Any] = ["type": "close", "code": code, "reason": reason]
    if let error { event["error"] = error }
    emit(event)
  }

  func handOver(_ record: HandOverRecord) throws {
    guard let sendKey = Data(base64Encoded: record.sendKey), let receiveKey = Data(base64Encoded: record.receiveKey) else {
      throw ChannelError.malformed("key")
    }
    let session = ChannelSession(
      sendKey: sendKey, sendRecords: UInt64(record.sendRecords),
      receiveKey: receiveKey, receiveRecords: UInt64(record.receiveRecords),
      upgrade: record.upgrade, accept: record.accept, compression: record.compression,
      deliver: { [socket] in socket.send($0) })
    lock.lock()
    self.session = session
    lock.unlock()
    try session.start()
  }

  /// A message from the Server's socket: bytes for JavaScript's handshake, or, once handed over, records to open.
  func received(_ outer: Data) {
    lock.lock()
    let session = self.session
    lock.unlock()
    guard let session else {
      event(["type": "bytes", "data": outer.base64EncodedString()])
      return
    }
    do {
      for inner in try session.receive(outer) {
        if case .close(let code, let reason) = inner {
          ended(code: code, reason: reason, error: nil)
          socket.close()
        } else {
          event(describe(inner))
        }
      }
    } catch {
      ended(code: 1006, reason: "", error: "\(error)")
      socket.close()
    }
  }

  func send(_ message: String) throws {
    lock.lock()
    let session = self.session
    lock.unlock()
    guard let session else { throw ChannelError.malformed("not handed over") }
    try session.send(message: message)
  }

  func close(code: Int, reason: String) {
    lock.lock()
    let session = self.session
    lock.unlock()
    try? session?.close(code: code, reason: reason)
    socket.close()
  }

  private func describe(_ inner: InnerEvent) -> [String: Any] {
    switch inner {
    case .open: return ["type": "open"]
    case .message(let text): return ["type": "message", "data": text]
    case .close: return [:]
    }
  }
}

/// The channel's WebSocket, owned natively (#2704). JavaScript opens the socket and runs the Noise handshake over it, then hands over the session keys; from there this module decrypts each record, and hands JavaScript one message string per event, and does the reverse to send.
public final class ArgoChannelModule: Module {
  private var channels: [String: Channel] = [:]
  private let channelsLock = NSLock()
  private var pathMonitor: NWPathMonitor?
  private var lastPathFingerprint: String?

  public func definition() -> ModuleDefinition {
    Name("ArgoChannel")

    Events("channel")

    OnStartObserving {
      self.startPathMonitor()
    }

    OnStopObserving {
      self.stopPathMonitor()
    }

    OnDestroy {
      self.stopPathMonitor()
    }

    AsyncFunction("open") { (id: String, request: OpenRecord) async throws in
      let url = request.url
      let timeoutMs = request.timeoutMs
      let headers = request.headers
      guard let address = URL(string: url) else { throw ChannelError.malformed("url") }
      let socket = ChannelSocket(url: address, headers: headers)
      let channel = Channel(socket: socket) { [weak self] event in
        var tagged = event
        tagged["id"] = id
        self?.sendEvent("channel", tagged)
      }
      socket.onMessage = { channel.received($0) }
      socket.onClose = { [weak self] code, reason, error in
        channel.ended(code: code, reason: reason, error: error)
        self?.forget(id)
      }
      self.channelsLock.lock()
      self.channels[id] = channel
      self.channelsLock.unlock()
      do {
        try await socket.open(timeout: timeoutMs / 1000)
      } catch {
        self.forget(id)
        throw error
      }
    }

    // `Data` is a `Uint8Array` on the JavaScript side.
    Function("write") { (id: String, bytes: Data) in
      self.channel(id)?.socket.send(bytes)
    }

    Function("handOver") { (id: String, record: HandOverRecord) in
      try self.channel(id)?.handOver(record)
    }

    Function("send") { (id: String, message: String) in
      try self.channel(id)?.send(message)
    }

    Function("close") { (id: String, code: Int, reason: String) in
      self.channel(id)?.close(code: code, reason: reason)
    }
  }

  private func channel(_ id: String) -> Channel? {
    channelsLock.lock()
    defer { channelsLock.unlock() }
    return channels[id]
  }

  private func forget(_ id: String) {
    channelsLock.lock()
    channels[id] = nil
    channelsLock.unlock()
  }

  private func startPathMonitor() {
    channelsLock.lock()
    let alreadyRunning = pathMonitor != nil
    let monitor = alreadyRunning ? nil : NWPathMonitor()
    if let monitor { pathMonitor = monitor }
    channelsLock.unlock()
    guard let monitor else { return }

    monitor.pathUpdateHandler = { [weak self] path in
      guard let self else { return }
      let status: String
      switch path.status {
      case .satisfied: status = "satisfied"
      case .unsatisfied: status = "unsatisfied"
      case .requiresConnection: status = "requires-connection"
      @unknown default: status = "unknown"
      }
      let interfaces: [(NWInterface.InterfaceType, String)] = [
        (.wifi, "wifi"), (.cellular, "cellular"), (.wiredEthernet, "ethernet"), (.other, "other")
      ]
      let types = interfaces.filter { path.usesInterfaceType($0.0) }.map { $0.1 }
      let state = ([status] + types).joined(separator: ",")
      // Include active interface names and gateways so same-interface cellular handovers still trigger reconnects.
      let interfaceNames = path.availableInterfaces.map { "\($0.name):\($0.type)" }.joined(separator: "|")
      let gateways = path.gateways.map { "\($0)" }.joined(separator: "|")
      let fingerprint = "\(state)#\(interfaceNames)#\(gateways)"

      self.channelsLock.lock()
      let previous = self.lastPathFingerprint
      self.lastPathFingerprint = fingerprint
      self.channelsLock.unlock()

      if previous != nil && previous != fingerprint && path.status == .satisfied {
        self.sendEvent("channel", ["type": "network-path", "state": state])
      }
    }
    monitor.start(queue: DispatchQueue(label: "dev.argo.channel-network-path"))
  }

  private func stopPathMonitor() {
    channelsLock.lock()
    let monitor = pathMonitor
    pathMonitor = nil
    lastPathFingerprint = nil
    channelsLock.unlock()
    monitor?.cancel()
  }
}
