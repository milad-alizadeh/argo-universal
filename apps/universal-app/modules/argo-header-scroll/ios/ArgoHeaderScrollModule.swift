import ExpoModulesCore
import UIKit

public final class ArgoHeaderScrollModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ArgoHeaderScroll")

    View(HeaderScrollView.self) {
      Prop("selected") { (view: HeaderScrollView, selected: Bool) in
        view.selected = selected
      }
    }
  }
}

final class HeaderScrollView: ExpoView {
  var selected = false {
    didSet {
      if selected {
        setNeedsLayout()
      } else {
        clearRegistration()
      }
    }
  }

  private weak var registeredController: UIViewController?
  private weak var registeredScrollView: UIScrollView?

  override func didMoveToWindow() {
    super.didMoveToWindow()

    if window == nil {
      clearRegistration()
    } else {
      setNeedsLayout()
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()

    guard selected, window != nil,
          let controller = stackScreen(),
          let scroll = firstScrollView(in: self),
          controller.contentScrollView(for: .top) !== scroll else { return }

    clearRegistration()
    controller.setContentScrollView(scroll, for: .top)
    registeredController = controller
    registeredScrollView = scroll
  }

  // The pager has its own child controller. The stack entry owns the navigation bar.
  private func stackScreen() -> UIViewController? {
    var responder: UIResponder? = next
    while let current = responder {
      if let controller = current as? UIViewController,
         controller.navigationController?.viewControllers.contains(where: { $0 === controller }) == true {
        return controller
      }
      responder = current.next
    }
    return nil
  }

  private func clearRegistration() {
    if let controller = registeredController, let scroll = registeredScrollView,
       controller.contentScrollView(for: .top) === scroll {
      controller.setContentScrollView(nil, for: .top)
    }
    registeredController = nil
    registeredScrollView = nil
  }
}

private func firstScrollView(in view: UIView) -> UIScrollView? {
  if let scroll = view as? UIScrollView { return scroll }
  for child in view.subviews {
    if let scroll = firstScrollView(in: child) { return scroll }
  }
  return nil
}
