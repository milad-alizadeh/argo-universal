import SwiftUI
import UIKit

// One set of controls, built twice: for the prototype's host and for a real Simulator.
let kinds = [
  "list", "menu", "context", "alert", "actions", "sheet", "wheel", "dates", "fields", "bars",
  "keyboard",
]

private struct Rows: View {
  @State var on = true
  @State var compact = "default"
  @State var part = 0
  @State var level = 0.4

  var body: some View {
    List {
      Section("Composer") {
        Toggle("Follow-up suggestions", isOn: $on)
        Picker("Auto-compact", selection: $compact) {
          Text("Agent default").tag("default")
          Text("50k").tag("50k")
          Text("100k").tag("100k")
        }
        LabeledContent("Version", value: "1.0")
        Slider(value: $level)
      }
      Section {
        Picker("Scheme", selection: $part) {
          Text("Light").tag(0)
          Text("Dark").tag(1)
        }.pickerStyle(.segmented)
        Button("Sign out", role: .destructive) {}
      }
    }
  }
}

private struct Fields: View {
  @State var name = ""
  @State var address = "http://127.0.0.1"

  var body: some View {
    Form {
      TextField("Name", text: $name)
      TextField("Address", text: $address)
      SecureField("Code", text: $name)
      Stepper("Retries", value: .constant(2))
      Button("Save") {}.buttonStyle(.borderedProminent)
      Button("Cancel") {}.buttonStyle(.bordered)
      Button("Glass") {}.buttonStyle(.glass)
      ProgressView(value: 0.4)
    }
  }
}

private struct Wheel: View {
  @State var size = 2

  var body: some View {
    Picker("Size", selection: $size) {
      ForEach(1..<9) { Text("\($0)0k").tag($0) }
    }.pickerStyle(.wheel)
  }
}

private struct Dates: View {
  @State var date = Date(timeIntervalSince1970: 1_797_465_600)

  var body: some View {
    DatePicker("Start", selection: $date).datePickerStyle(.graphical).padding()
      .environment(\.timeZone, .gmt).environment(\.locale, Locale(identifier: "en_US"))
  }
}

final class Example: NSObject, UIContextMenuInteractionDelegate {
  let kind: String
  let root: UIViewController
  private let card = UILabel(frame: CGRect(x: 40, y: 240, width: 322, height: 80))
  private var interaction: UIContextMenuInteraction?

  init(_ kind: String) {
    self.kind = kind
    switch kind {
    case "wheel": root = UIHostingController(rootView: Wheel())
    case "dates": root = UIHostingController(rootView: Dates())
    case "fields": root = UIHostingController(rootView: Fields())
    case "bars": root = Example.bars()
    case "keyboard": root = Example.typing()
    default: root = UIHostingController(rootView: Rows())
    }
    super.init()
    if kind == "context" { addCard() }
  }

  private static func bars() -> UIViewController {
    let page = UIHostingController(rootView: Rows())
    page.navigationItem.title = "Settings"
    page.navigationItem.rightBarButtonItem = UIBarButtonItem(systemItem: .add)
    page.navigationItem.searchController = UISearchController()
    let stack = UINavigationController(rootViewController: page)
    stack.navigationBar.prefersLargeTitles = true
    return stack
  }

  private static func typing() -> UIViewController {
    let page = UIViewController()
    page.view.backgroundColor = .systemBackground
    let field = UITextField(frame: CGRect(x: 20, y: 120, width: 362, height: 44))
    field.borderStyle = .roundedRect
    field.placeholder = "Message"
    page.view.addSubview(field)
    return page
  }

  private func addCard() {
    card.text = "Hold this Session"
    card.textAlignment = .center
    card.backgroundColor = .secondarySystemGroupedBackground
    card.isUserInteractionEnabled = true
    let menu = UIContextMenuInteraction(delegate: self)
    card.addInteraction(menu)
    interaction = menu
    root.view.addSubview(card)
  }

  func contextMenuInteraction(
    _ interaction: UIContextMenuInteraction, configurationForMenuAtLocation location: CGPoint
  ) -> UIContextMenuConfiguration? {
    UIContextMenuConfiguration(actionProvider: { _ in Example.actions })
  }

  private static var actions: UIMenu {
    UIMenu(children: [
      UIAction(title: "Rename", image: UIImage(systemName: "pencil")) { _ in },
      UIAction(title: "Archive", image: UIImage(systemName: "archivebox")) { _ in },
      UIMenu(
        options: .displayInline,
        children: [
          UIAction(title: "Delete", image: UIImage(systemName: "trash"), attributes: .destructive) {
            _ in
          }
        ]),
    ])
  }

  // Opens what the kind shows over its page, once the page is on screen.
  func open() {
    switch kind {
    case "menu": button(in: root.view)?.performPrimaryAction()
    case "context": hold()
    case "keyboard": root.view.subviews.first?.becomeFirstResponder()
    case "alert", "actions": present(question())
    case "sheet":
      let sheet = UIHostingController(rootView: Fields())
      sheet.sheetPresentationController?.detents = [.medium(), .large()]
      sheet.sheetPresentationController?.prefersGrabberVisible = true
      present(sheet)
    default: break
    }
  }

  private func question() -> UIAlertController {
    let alert = UIAlertController(
      title: "Delete this Session?", message: "You can't undo this.",
      preferredStyle: kind == "alert" ? .alert : .actionSheet)
    alert.addAction(UIAlertAction(title: "Delete", style: .destructive))
    alert.addAction(UIAlertAction(title: "Archive", style: .default))
    alert.addAction(UIAlertAction(title: "Cancel", style: .cancel))
    return alert
  }

  private func present(_ page: UIViewController) {
    undeferred { self.root.present(page, animated: false) }
  }

  private func hold() {
    guard let interaction else { return }
    let show = NSSelectorFromString("_presentMenuAtLocation:")
    guard interaction.responds(to: show) else { return print("no context menu call") }
    typealias Show = @convention(c) (AnyObject, Selector, CGPoint) -> Void
    unsafeBitCast(interaction.method(for: show), to: Show.self)(
      interaction, show, CGPoint(x: 160, y: 40))
  }

  private func button(in view: UIView) -> UIButton? {
    if let button = view as? UIButton, button.menu != nil { return button }
    for child in view.subviews {
      if let found = button(in: child) { return found }
    }
    return nil
  }
}

// UIKit waits for the app's own run loop before a transition. Nothing waits here.
private func undeferred(_ run: @escaping @convention(block) () -> Void) {
  let call = NSSelectorFromString("_performWithoutDeferringTransitions:")
  typealias Call = @convention(c) (AnyObject, Selector, @convention(block) () -> Void) -> Void
  guard let method = class_getClassMethod(UIViewController.self, call) else { return run() }
  unsafeBitCast(method_getImplementation(method), to: Call.self)(UIViewController.self, call, run)
}
