import Foundation

/// How the soft glow is drawn, and the launch arguments that hold a frame still for a capture.
///
/// The inner light, the bloom and the band are soft, so they are laid out at
/// ``softScale`` of the view on each axis and scaled back up. The 1pt stroke
/// stays at full size: at a quarter it is a fraction of a pixel and smears,
/// and it has no blur so it is cheap. Launch arguments apply only with
/// `-ArgoVoiceGlowBenchmark`, so a normal launch ignores them.
enum VoiceGlowRaster {
    /// Fraction of the view, on each axis, the soft layers are drawn at.
    /// A quarter is a sixteenth of the pixels. The stroke is not included.
    static let softScale = 0.25

    /// Display time a frozen capture holds, after four seconds of the real driver.
    private static let heldTime = 1004.0

    private static let arguments = ProcessInfo.processInfo.arguments

    static let benchmarking = arguments.contains("-ArgoVoiceGlowBenchmark")

    /// The soft-layer scale for this launch. `1` keeps today's full-size drawing.
    static let scale: Double = {
        guard benchmarking, let raw = argument("-ArgoVoiceGlowRaster"), let value = Double(raw), value > 0, value <= 1 else {
            return softScale
        }
        return value
    }()

    /// Hold one settled frame so two scales can be compared at the same phase.
    static let frozen = benchmarking && arguments.contains("-ArgoVoiceGlowFreeze")

    /// Draw nothing, so a trace can show the glow's own cost.
    static let suppressed = benchmarking && arguments.contains("-ArgoVoiceGlowHidden")

    static let mood: VoiceMood? = {
        guard benchmarking, let name = argument("-ArgoVoiceGlowMood") else { return nil }
        switch name {
        case "happy": return .happy
        case "angry": return .angry
        case "sad": return .sad
        case "calm": return .calm
        default: return nil
        }
    }()

    /// Level a frozen frame uses, so the benchmark's timer cannot move it.
    static var fixedLevel: Double? {
        guard frozen else { return nil }
        return argument("-ArgoVoiceGlowBenchmark") == "speaking" ? 0.6 : 0
    }

    static func clock(_ date: Date) -> Double {
        frozen ? heldTime : date.timeIntervalSinceReferenceDate
    }

    /// Deep danger red, the muted rim's palette, for a capture. A normal launch keeps the voice palette.
    static func options(dark: Bool) -> VoiceGlowOptions {
        guard benchmarking, arguments.contains("-ArgoVoiceGlowMuted") else { return .init() }
        let colour = dark ? VoiceGlowColor(197, 0, 39) : VoiceGlowColor(121, 0, 18)
        let deeper = dark ? VoiceGlowColor(167, 0, 33) : VoiceGlowColor(103, 0, 15)
        let deepest = dark ? VoiceGlowColor(138, 0, 27) : VoiceGlowColor(85, 0, 13)
        var options = VoiceGlowOptions()
        options.colors = [colour, deeper, colour, deepest, colour, deeper, colour]
        return options
    }

    /// Remembers that a frozen engine has already been driven to the held frame.
    /// A Bool in `@State` would rebuild the view and run the warmup again.
    final class Warmup {
        var settled = false
    }

    /// Warm a frozen capture, then step once at `time`. A view builder can only hold the result.
    static func advance(
        _ engine: VoiceGlowEngine, state: Warmup, input: VoiceGlowInput, config: VoiceGlowConfig, size: CGSize,
        time: Double
    ) -> VoiceGlowFrame {
        warm(engine, state: state, input: input, config: config, size: size)
        return engine.step(time: time, input: input, config: config, size: size)
    }

    /// Step the driver for four seconds, then leave it on the held frame.
    /// The first step has no previous time, so it advances one sixtieth; the rest follow the 30fps clock.
    private static func warm(
        _ engine: VoiceGlowEngine, state: Warmup, input: VoiceGlowInput, config: VoiceGlowConfig, size: CGSize
    ) {
        guard frozen, !state.settled else { return }
        state.settled = true
        let step = 1.0 / 30
        var time = heldTime - 4
        while time < heldTime - 0.0001 {
            time = min(heldTime, time + step)
            _ = engine.step(time: time, input: input, config: config, size: size)
        }
    }

    private static func argument(_ flag: String) -> String? {
        guard let index = arguments.firstIndex(of: flag), index + 1 < arguments.count else { return nil }
        let value = arguments[index + 1]
        return value.hasPrefix("-") ? nil : value
    }
}
