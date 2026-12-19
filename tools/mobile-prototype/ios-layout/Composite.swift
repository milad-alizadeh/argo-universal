// Draws layer archives from the iOS process with the Mac's own Core Animation, on the GPU and
// off screen. Arguments: the PNG to write, then one archive for each window, back to front.
// With no arguments it stays up and draws one picture for each line of JSON on its input,
// {"picture": path, "layers": [paths]}, which saves starting Metal for every picture.
import AppKit
import ImageIO
import Metal
import QuartzCore

// The phone's screen in pixels; PHONE_PIXELS="width height scale" names another phone.
private let size = (ProcessInfo.processInfo.environment["PHONE_PIXELS"] ?? "1206 2622 3").split(separator: " ")
  .compactMap { Int($0) }
private let width = size[0], height = size[1], scale = CGFloat(size[2])

private func fail(_ text: String) -> Never {
  fputs("composite: \(text)\n", stderr)
  exit(1)
}

// Core Animation's own reader of layer archives, which is not in the Mac's headers.
private let package: AnyClass = NSClassFromString("CAPackage") ?? { fail("this macOS has no CAPackage") }()
private typealias Read = @convention(c) (AnyClass, Selector, NSData, NSString, AnyObject?, UnsafeMutablePointer<NSError?>?)
  -> NSObject?
private let readName = NSSelectorFromString("packageWithData:type:options:error:")
private let read = unsafeBitCast(
  class_getMethodImplementation(object_getClass(package), readName), to: Read.self)

private func collect(_ layer: CALayer, _ sources: inout [String: CALayer], _ portals: inout [CALayer]) {
  if let name = layer.name {
    if name.hasPrefix("source-") { sources[name] = layer }
    if name.hasPrefix("portal-") { portals.append(layer) }
  }
  for child in layer.sublayers ?? [] { collect(child, &sources, &portals) }
}

// Server.swift named both ends of each portal, because the archive drops the link.
private func joinPortals(_ root: CALayer) {
  var sources: [String: CALayer] = [:]
  var portals: [CALayer] = []
  collect(root, &sources, &portals)
  for portal in portals { portal.setValue(sources[String(portal.name!.dropFirst(7))], forKey: "sourceLayer") }
}

private func window(_ file: String) throws -> CALayer {
  var error: NSError?
  let data = try Data(contentsOf: URL(fileURLWithPath: file)) as NSData
  let made = read(package, readName, data, "com.apple.coreanimation-archive", nil, &error)
  guard let root = made?.value(forKey: "rootLayer") as? CALayer else {
    throw error ?? NSError(domain: "composite", code: 1, userInfo: [NSLocalizedDescriptionKey: "no layers in \(file)"])
  }
  joinPortals(root)
  root.anchorPoint = .zero
  root.position = .zero
  root.isHidden = false
  return root
}

private let device = MTLCreateSystemDefaultDevice() ?? { fail("no Metal device") }()
private let queue = device.makeCommandQueue()!
private let space = CGColorSpace(name: CGColorSpace.sRGB)!
private let texture: MTLTexture = {
  let kind = MTLTextureDescriptor.texture2DDescriptor(
    pixelFormat: .bgra8Unorm, width: width, height: height, mipmapped: false)
  kind.usage = [.renderTarget, .shaderRead, .shaderWrite]
  kind.storageMode = .shared
  return device.makeTexture(descriptor: kind)!
}()

private func draw(_ files: [String]) throws {
  let pixels = CALayer()
  pixels.anchorPoint = .zero
  pixels.bounds = CGRect(x: 0, y: 0, width: width, height: height)
  pixels.isGeometryFlipped = true
  let points = CALayer()
  points.anchorPoint = .zero
  points.bounds = CGRect(x: 0, y: 0, width: CGFloat(width) / scale, height: CGFloat(height) / scale)
  points.transform = CATransform3DMakeScale(scale, scale, 1)
  for file in files { points.addSublayer(try window(file)) }
  pixels.addSublayer(points)
  let renderer = CARenderer(
    mtlTexture: texture, options: [kCARendererColorSpace: space, kCARendererMetalCommandQueue: queue])
  renderer.layer = pixels
  renderer.bounds = pixels.bounds
  CATransaction.flush()
  // Glass samples what lies behind it, so it needs a second frame.
  for _ in 0..<2 {
    renderer.beginFrame(atTime: CACurrentMediaTime(), timeStamp: nil)
    renderer.addUpdate(renderer.bounds)
    renderer.render()
    renderer.endFrame()
    let end = queue.makeCommandBuffer()!
    end.commit()
    end.waitUntilCompleted()
  }
  renderer.layer = nil
}

private func save(_ file: String) throws {
  let row = width * 4
  var bytes = [UInt8](repeating: 0, count: row * height)
  // The renderer's first row is the bottom of the screen.
  for y in 0..<height {
    texture.getBytes(
      &bytes[(height - 1 - y) * row], bytesPerRow: row, from: MTLRegionMake2D(0, y, width, 1), mipmapLevel: 0)
  }
  let info = CGImageAlphaInfo.noneSkipFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
  let context = CGContext(
    data: &bytes, width: width, height: height, bitsPerComponent: 8, bytesPerRow: row, space: space,
    bitmapInfo: info)
  let url = URL(fileURLWithPath: file) as CFURL
  guard let image = context?.makeImage(),
    let out = CGImageDestinationCreateWithURL(url, "public.png" as CFString, 1, nil)
  else { throw NSError(domain: "composite", code: 2, userInfo: [NSLocalizedDescriptionKey: "cannot write \(file)"]) }
  CGImageDestinationAddImage(out, image, nil)
  CGImageDestinationFinalize(out)
}

private let words = CommandLine.arguments
if words.count >= 3 {
  do {
    try draw(Array(words[2...]))
    try save(words[1])
  } catch { fail(error.localizedDescription) }
} else {
  while let line = readLine() {
    var answer: [String: Any] = ["ok": true]
    do {
      let order = try JSONSerialization.jsonObject(with: Data(line.utf8)) as? [String: Any]
      guard let picture = order?["picture"] as? String, let layers = order?["layers"] as? [String] else {
        throw NSError(domain: "composite", code: 3, userInfo: [NSLocalizedDescriptionKey: "not an order"])
      }
      try autoreleasepool {
        try draw(layers)
        try save(picture)
      }
    } catch { answer = ["error": error.localizedDescription] }
    var data = try! JSONSerialization.data(withJSONObject: answer)
    data.append(10)
    FileHandle.standardOutput.write(data)
  }
}
