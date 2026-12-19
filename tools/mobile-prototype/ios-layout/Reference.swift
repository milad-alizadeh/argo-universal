import UIKit

// The same controls as an ordinary app on a leased Simulator, for the reference pictures.
final class Scene: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?
  private var example: Example?

  func scene(
    _ scene: UIScene, willConnectTo session: UISceneSession,
    options: UIScene.ConnectionOptions
  ) {
    let example = Example(UserDefaults.standard.string(forKey: "kind") ?? "list")
    let window = UIWindow(windowScene: scene as! UIWindowScene)
    window.overrideUserInterfaceStyle =
      UserDefaults.standard.bool(forKey: "dark") ? .dark : .light
    window.rootViewController = example.root
    window.makeKeyAndVisible()
    self.window = window
    self.example = example
    DispatchQueue.main.asyncAfter(deadline: .now() + 1) {
      UIView.setAnimationsEnabled(false)
      example.open()
    }
  }
}

@main final class App: UIResponder, UIApplicationDelegate {
  func application(
    _ application: UIApplication, configurationForConnecting session: UISceneSession,
    options: UIScene.ConnectionOptions
  ) -> UISceneConfiguration {
    let scene = UISceneConfiguration(name: nil, sessionRole: session.role)
    scene.delegateClass = Scene.self
    return scene
  }
}
