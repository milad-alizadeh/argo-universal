import SwiftUI
import UIKit

/// Reports whether the glow's view is on display.
///
/// A covered Conversation stays in the SwiftUI tree, and a paused timeline
/// would keep painting its last frame, so the glow is removed until the view
/// is back. This stack never lowers a shown screen's activity state (it stays
/// at 2, and lowering it throws), so polling that state cannot see a cover.
/// UIKit removes the covered controller's view when the push finishes, and
/// `didMoveToWindow` is that signal. A focus prop would wait on JavaScript,
/// which a frozen screen does not run. Leaving the app keeps the view in the
/// window, so resigning active is watched on its own.
struct VoiceGlowVisibility: UIViewRepresentable {
    var onChange: (Bool) -> Void

    func makeUIView(context: Context) -> VoiceGlowVisibilityView {
        let view = VoiceGlowVisibilityView()
        view.onChange = onChange
        return view
    }

    func updateUIView(_ view: VoiceGlowVisibilityView, context: Context) {
        view.onChange = onChange
        view.publish()
    }
}

final class VoiceGlowVisibilityView: UIView {
    var onChange: ((Bool) -> Void)?
    private var tokens: [NSObjectProtocol] = []
    private var last: Bool?

    override init(frame: CGRect) {
        super.init(frame: frame)
        isUserInteractionEnabled = false
        backgroundColor = .clear
        isAccessibilityElement = false
        let center = NotificationCenter.default
        let names: [Notification.Name] = [
            UIApplication.willResignActiveNotification,
            UIApplication.didBecomeActiveNotification,
            ProcessInfo.thermalStateDidChangeNotification,
        ]
        tokens = names.map { name in
            center.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
                self?.publish()
            }
        }
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { nil }

    deinit {
        tokens.forEach(NotificationCenter.default.removeObserver)
    }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        publish()
    }

    override func didMoveToSuperview() {
        super.didMoveToSuperview()
        publish()
    }

    func publish() {
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            let shown = Self.shown(from: self)
            guard shown != self.last else { return }
            self.last = shown
            self.onChange?(shown)
        }
    }

    private static func shown(from view: UIView) -> Bool {
        if VoiceGlowRaster.suppressed { return false }
        let thermal = ProcessInfo.processInfo.thermalState
        if thermal == .serious || thermal == .critical { return false }
        guard view.window != nil, UIApplication.shared.applicationState == .active else { return false }
        var current: UIView? = view
        while let node = current {
            if node.isHidden { return false }
            current = node.superview
        }
        return true
    }
}
