import SwiftUI
import UIKit

struct Request: Decodable {
  let action: String
  let rows: [[String]]
  let capture: String?
  let option: String?
}

final class Events: NSObject, UINavigationControllerDelegate {
  var activate: [String: () -> Void] = [:]
  var action = ""
  var lifecycle: [String] = []
  func navigationController(
    _ nav: UINavigationController, didShow page: UIViewController, animated: Bool
  ) {
    lifecycle.append("didShow " + (page.title ?? "?"))
  }
}

// Invoke SwiftUI's own button action through the mounted configuration.
struct AgentButton: PrimitiveButtonStyle {
  let events: Events
  let name: String
  func makeBody(configuration: Configuration) -> some View {
    SwiftUI.Button(configuration).buttonStyle(.plain)
      .onAppear { events.activate[name] = { configuration.trigger() } }
      .onDisappear { events.activate[name] = nil }
  }
}

struct Page: View {
  let rows: [[String]]
  let events: Events
  var body: some View {
    List(rows.indices, id: \.self) { index in
      cell(rows[index])
    }
  }
  @ViewBuilder func cell(_ r: [String]) -> some View {
    if r[0] == "button" {
      let p = button(r)
      let row = try! JSONDecoder().decode(Row.self, from: Data(r[4].utf8))
      let slot = HStack {
        if let symbol = row.symbol, UIImage(systemName: symbol) != nil {
          Image(systemName: symbol).foregroundStyle(.primary)
        }
        Text(row.title)
        Spacer()
        if let value = row.value { Text(value).foregroundStyle(.secondary) }
        Image(systemName: row.disclosure).foregroundStyle(.tertiary)
      }.lineLimit(1).contentShape(Rectangle())
      let control = Button(props: p).environment(\.slotContent, AnyView(slot)).disabled(
        r[1] == "-1")
      if CommandLine.arguments.contains("--touch") {
        control.tint(.primary)
      } else {
        control.buttonStyle(AgentButton(events: events, name: r[2]))
      }
    } else if r[0] == "Switch" {
      ToggleView(props: toggle(r)).disabled(r[4] != "ready")
    } else if r[0] == "ExpoPicker" {
      PickerView(props: picker(r)).pickerStyle(.menu).disabled(r[4] != "ready")
    }
  }
  func button(_ r: [String]) -> ButtonProps {
    let p = ButtonProps()
    p.onButtonPress.press = { events.action = r[1] }
    return p
  }
  func toggle(_ r: [String]) -> ToggleProps {
    let p = ToggleProps()
    p.label = r[2]
    p.isOn = r[3] == "true"
    p.onIsOnChange.emit = { events.action = "toggle \($0)" }
    return p
  }
  func picker(_ r: [String]) -> PickerProps {
    let p = PickerProps()
    let slots = try! JSONDecoder().decode(PickerSlots.self, from: Data(r[5].utf8))
    p.children = slots
    p.selection = Either(first: r[6])
    p.onSelectionChange.select = { tag in
      if let i = slots.options.firstIndex(where: { $0.tag == tag }) {
        events.action = "selection \(i)"
      }
    }
    return p
  }
}

final class Screen: UIHostingController<Page> {
  override func didMove(toParent parent: UIViewController?) {
    super.didMove(toParent: parent)
    rootView.events.lifecycle.append((parent == nil ? "removed " : "added ") + (title ?? "?"))
  }
  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    rootView.events.lifecycle.append("appeared " + (title ?? "?"))
  }
  override func viewDidDisappear(_ animated: Bool) {
    super.viewDidDisappear(animated)
    rootView.events.lifecycle.append("disappeared " + (title ?? "?"))
  }
}

extension UIMenu {
  var choices: [UIAction] {
    children.flatMap { item -> [UIAction] in
      if let choice = item as? UIAction { return [choice] }
      return (item as? UIMenu)?.choices ?? []
    }
  }
}

extension UIView {
  var subtree: [UIView] { [self] + subviews.flatMap { $0.subtree } }

  func menuButton() -> UIButton? {
    if let b = self as? UIButton, b.menu != nil { return b }
    for child in subviews { if let b = child.menuButton() { return b } }
    return nil
  }
  func find<T: UIView>(_ kind: T.Type) -> T? {
    if let match = self as? T { return match }
    for child in subviews { if let match = child.find(kind) { return match } }
    return nil
  }
}

extension CALayer {
  func busy(_ now:CFTimeInterval) -> Bool {
    if let keys = animationKeys() {
      let t = convertTime(now,from:nil)
      for key in keys {
        if let a = animation(forKey:key), a.repeatCount.isFinite, a.repeatCount < 100,
          a.duration > 0, a.speed > 0,
          t < a.beginTime + a.duration * Double(max(1,a.repeatCount)) / Double(a.speed) { return true }
      }
    }
    return sublayers?.contains { $0.busy(now) } ?? false
  }
}

final class Surface: UIWindow {
  override func sendEvent(_ event: UIEvent) {
    for t in event.allTouches ?? [] {
      fputs(
        "window phase=\(t.phase.rawValue) point=\(t.location(in:self)) target=\(String(describing:t.view.map { type(of:$0) }))\n",
        stderr)
    }
    super.sendEvent(event)

  }
}

@main enum Host {
  static func main() throws {
    let window = Surface(windowScene: phone_scene())
    window.frame = CGRect(x: 0, y: 0, width: 402, height: 874)
    window.overrideUserInterfaceStyle = CommandLine.arguments.contains("--dark") ? .dark : .light
    let nav = UINavigationController()
    let events = Events()
    nav.delegate = events
    window.rootViewController = nav
    UIView.setAnimationsEnabled(false)
    window.makeKeyAndVisible()
    nav.beginAppearanceTransition(true, animated: false)
    nav.endAppearanceTransition()
    precondition(window.traitCollection.userInterfaceIdiom == .phone)
    bind_surface(window)
    let touch = CommandLine.arguments.contains("--touch")
    var mounted = [[String]]()
    while let line = readLine() {
      let req = try JSONDecoder().decode(Request.self, from: Data(line.utf8))
      events.action = ""
      events.lifecycle = []
      var point: [CGFloat] = []
      var delivered = true
      func tap(_ view: UIView) {
        let x = view.bounds.midX
        let p = view.convert(CGPoint(x: x, y: view.bounds.midY), to: window)
        guard view.window === window, window.hitTest(p, with: nil) != nil else { exit(10) }
        point = [p.x, p.y]
        fputs("target \(p) \(type(of:window.hitTest(p,with:nil)!))\n", stderr)
        delivered = false
        if let control = view as? UISwitch, CommandLine.arguments.contains("--drag") {
          let half = control.bounds.width * (control.isOn ? -0.28 : 0.28)
          let origin = CGPoint(x:p.x-half,y:p.y)
          let end = CGPoint(x:p.x+half,y:p.y)
          point = [origin.x,origin.y,end.x,end.y]
          phone_drag(origin,end,0.14) { delivered = true }
        } else { phone_drag(p,p,0.05) { delivered = true } }
      }
      switch req.action {
      case "mount":
        mounted = req.rows.filter { ["button", "Switch", "ExpoPicker"].contains($0[0]) }
        let page = Page(rows: mounted, events: events)
        let title = req.rows.first { $0[0] == "title" }![1]
        if let current = nav.topViewController as? UIHostingController<Page>, current.title == title
        {
          current.rootView = page
        } else {
          let vc = Screen(rootView: page)
          vc.title = title
          vc.navigationItem.backButtonDisplayMode = .minimal
          undeferred { nav.pushViewController(vc, animated: false) }
        }
      case "back":
        if touch {
          guard
            let back = nav.navigationBar.subtree.first(where: {
              $0 is UIControl && $0.bounds.width > 20 && $0.convert($0.bounds, to: window).midX < 80
            })
          else { exit(13) }
          tap(back)
          break
        }
        undeferred { guard nav.popViewController(animated: false) != nil else { exit(2) } }
      case "menu":
        guard let button = nav.topViewController?.view.menuButton() else { exit(6) }
        if touch { tap(button) } else { button.performPrimaryAction() }
      case "choose":
        guard let option = req.option, nav.presentedViewController != nil,
          let button = nav.topViewController?.view.menuButton(),
          let menu = button.menu, let interaction = button.contextMenuInteraction
        else { exit(8) }
        let matches = menu.choices.filter { $0.title == option }
        guard matches.count == 1, let choice = matches.first,
          !choice.attributes.contains(.disabled), choice.state == .off
        else { exit(9) }
        if touch {
          guard
            let cell = window.subtree.compactMap({ $0 as? UICollectionViewCell }).first(where: {
              cell in
              let center = cell.convert(
                CGPoint(x: cell.bounds.midX, y: cell.bounds.midY), to: window)
              return cell.subtree.contains(where: { ($0 as? UILabel)?.text == option })
                && window.hitTest(center, with: nil)?.isDescendant(of: cell) == true
            })
          else { exit(11) }
          tap(cell)
        } else {
          interaction.dismissMenu()
          button.sendAction(choice)
        }
      case "toggle":
        guard let control = nav.topViewController?.view.find(UISwitch.self), control.isEnabled
        else { exit(3) }
        if touch {
          tap(control)
          break
        }
        control.setOn(!control.isOn, animated: false)
        control.sendActions(for: .valueChanged)
      default:
        guard
          mounted.contains(where: { $0[0] == "button" && $0[2] == req.action && $0[1] != "-1" })
        else { exit(4) }
        if touch {
          guard let i = mounted.firstIndex(where: { $0[2] == req.action }),
            let cell = nav.topViewController?.view.find(UICollectionView.self)?.cellForItem(
              at: IndexPath(item: i, section: 0))
          else { exit(12) }
          tap(cell)
        } else {
          events.activate[req.action]!()
        }
      }
      let deadline = Date(timeIntervalSinceNow: 2)
      var ready = false
      repeat {
        window.layoutIfNeeded()
        CATransaction.flush()
        let view = nav.topViewController!.view!
        let staleBack = nav.viewControllers.count == 1 && nav.navigationBar.subtree.contains {
          $0 is UIControl && $0.bounds.width > 20 && $0.convert($0.bounds,to:window).midX < 80 && !$0.isHidden && $0.alpha > 0
        }
        if !delivered || (touch && req.action == "mount" && (staleBack || nav.transitionCoordinator != nil || window.layer.busy(CACurrentMediaTime()))) {
          _ = RunLoop.main.run(
            mode: .default, before: min(deadline, Date(timeIntervalSinceNow: 0.005)))
          continue
        }
        if req.action == "mount" {
          if let r = mounted.first(where: { $0[0] == "Switch" }) {
            if view.find(UICollectionView.self)?.visibleCells.count == mounted.count
              && mounted.filter({ $0[0] == "ExpoPicker" }).allSatisfy({
                $0[3] == view.menuButton()?.titleLabel?.text
              })
              && view.find(UISwitch.self)?.isOn == (r[3] == "true")
            {
              ready = true
              break
            }
          } else if (touch || !events.activate.isEmpty)
            && view.find(UICollectionView.self)?.visibleCells.isEmpty == false
          {
            ready = true
            break
          }
        } else if req.action == "menu" {
          if let modal = nav.presentedViewController, modal.view.window != nil {
            ready = true
            events.action = String(describing: type(of: modal))
            break
          }
        } else if req.action == "back" {
          if events.lifecycle.contains("removed Composer")
            && nav.visibleViewController?.title == "Settings"
          {
            events.action = "back"
            ready = true
            break
          }
        } else if !events.action.isEmpty && nav.presentedViewController == nil {
          ready = true
          break
        }
        _ = RunLoop.main.run(
          mode: .default, before: min(deadline, Date(timeIntervalSinceNow: 0.005)))
      } while Date() < deadline
      guard ready else {
        fputs(
          "Timed out page=\(nav.topViewController?.title ?? "?") switch=\(String(describing:nav.topViewController?.view.find(UISwitch.self)?.isOn)) waiting for native state: \(req.action) event=\(events.action) presenting=\(nav.presentedViewController != nil)\n",
          stderr)
        exit(7)
      }
      if let path = req.capture {
        guard let data = phone_layers(window.layer) else { exit(5) }
        try data.write(to: URL(fileURLWithPath: path))
      }
      let view = nav.topViewController!.view!
      let result: [String: Any] = [
        "title": nav.topViewController!.title!, "depth": nav.viewControllers.count,
        "touch": point, "event": events.action, "lifecycle": events.lifecycle,
        "displayed": view.menuButton()?.titleLabel?.text as Any,
        "selected": view.menuButton()?.menu?.selectedElements.map { $0.title } ?? [],
        "switch": view.find(UISwitch.self)?.isOn as Any,
        "cells": view.find(UICollectionView.self)?.visibleCells.count ?? -1,
      ]
      print(String(decoding: try JSONSerialization.data(withJSONObject: result), as: UTF8.self))
      fflush(stdout)
    }
  }
}

private func undeferred(_ run: @escaping @convention(block) () -> Void) {
  let call = NSSelectorFromString("_performWithoutDeferringTransitions:")
  typealias Call = @convention(c) (AnyObject, Selector, @convention(block) () -> Void) -> Void
  guard let method = class_getClassMethod(UIViewController.self, call) else { return run() }
  unsafeBitCast(method_getImplementation(method), to: Call.self)(UIViewController.self, call, run)
}
