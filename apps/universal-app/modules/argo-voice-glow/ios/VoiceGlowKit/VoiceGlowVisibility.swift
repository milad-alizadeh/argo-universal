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
struct VoiceGlowDisplayState: Equatable {
    let shown: Bool
    let throttled: Bool
}

struct VoiceGlowVisibility: UIViewRepresentable {
    var onChange: (VoiceGlowDisplayState) -> Void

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
    var onChange: ((VoiceGlowDisplayState) -> Void)?
    private var tokens: [NSObjectProtocol] = []
    private var last: VoiceGlowDisplayState?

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
            Notification.Name.NSProcessInfoPowerStateDidChange,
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
            let state = Self.displayState(from: self)
            guard state != self.last else { return }
            self.last = state
            self.onChange?(state)
        }
    }

    private static func displayState(from view: UIView) -> VoiceGlowDisplayState {
        if VoiceGlowRaster.suppressed {
            return VoiceGlowDisplayState(shown: false, throttled: false)
        }
        let info = ProcessInfo.processInfo
        let thermal = info.thermalState
        if thermal == .serious || thermal == .critical {
            return VoiceGlowDisplayState(shown: false, throttled: true)
        }
        let throttled = thermal == .fair || info.isLowPowerModeEnabled
        guard view.window != nil, UIApplication.shared.applicationState == .active else {
            return VoiceGlowDisplayState(shown: false, throttled: throttled)
        }
        var current: UIView? = view
        while let node = current {
            if node.isHidden {
                return VoiceGlowDisplayState(shown: false, throttled: throttled)
            }
            current = node.superview
        }
        return VoiceGlowDisplayState(shown: true, throttled: throttled)
    }
}
