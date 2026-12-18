import UIKit

// Draws one example and writes its layers for Composite.swift. Arguments: kind, scheme, file.
@main enum Host {
  static func main() {
    let scene = phoneScene()
    let example = Example(CommandLine.arguments[1])
    let window = UIWindow(windowScene: scene)
    window.frame = Device.screen
    window.overrideUserInterfaceStyle = CommandLine.arguments[2] == "dark" ? .dark : .light
    window.rootViewController = example.root
    UIView.setAnimationsEnabled(false)
    window.makeKeyAndVisible()
    settle(0.5)
    example.open()
    settle(1)
    let traits = window.traitCollection
    fputs("idiom \(traits.userInterfaceIdiom.rawValue) scale \(traits.displayScale)\n", stderr)
    fputs("\(traits)\n", stderr)
    guard let layers = phoneLayers(window.layer) else { exit(1) }
    try? layers.write(to: URL(fileURLWithPath: CommandLine.arguments[3]))
    // The keyboard is in a window of UIKit's own.
    let over = scene.windows.filter { $0 !== window && !$0.isHidden && $0 !== phoneBars(scene) }
    for (index, other) in over.enumerated() {
      try? phoneLayers(other.layer)?.write(
        to: URL(fileURLWithPath: CommandLine.arguments[3] + ".over\(index)"))
    }
    guard let bars = phoneLayers(phoneBars(scene).layer) else { exit(1) }
    try? bars.write(to: URL(fileURLWithPath: CommandLine.arguments[3] + ".bars"))
  }

  private static func settle(_ seconds: Double) {
    RunLoop.main.run(until: Date(timeIntervalSinceNow: seconds))
  }
}
