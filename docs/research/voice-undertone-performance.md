# Undertone: the cheapest way to draw the light

Research for the Undertone light of a Conversation (#2803): a soft light under the Composer, orange under the microphone end while the person talks, blue under the other end while the Agent talks, a faint blue that breathes while it thinks, a trace of orange when nobody speaks. The requirement is a steady 60 frames a second (120 where the display has them) with no hitch, drawn by the GPU, with as little CPU and battery as possible.

Every claim names the source that owns it. "Inference" marks reasoning no source states. "Read here" marks a fact read from the code installed in this repository. Measurements follow in [Measurements](#measurements).

## The short answer

Draw each light once as a static radial gradient on its own layer, and change only its opacity and transform. Every platform composites that on the GPU without drawing anything again:

| Platform | Draw | Move | Skia? |
| --- | --- | --- | --- |
| iOS | a radial `CAGradientLayer` (what a React Native `radial-gradient` background already is) | opacity and transform, by Core Animation or by Reanimated | No |
| Android | a `RadialGradient` shader on a plain View (the same React Native background) | View alpha and scale | No |
| Web and desktop | a CSS `radial-gradient` on one promoted layer | a short CSS transition on `opacity` and `transform` | No |

Skia is not the best choice here. On iOS, Skia 2.14 draws on the main thread each time a value changes. On Android a see-through canvas has to be a `TextureView`, its costly path. On the web it brings a 2.9 MB download and a WebGL context to draw two gradients CSS draws for nothing. Skia earns its place when the picture itself changes each frame, such as the travelling point of the rim light. Undertone's picture never changes: only how bright and how large it is.

What only measurement can settle: what the per-frame cost of each way to move the light is, and what a frosted card costs when the light under it changes.

## What the light needs

- Two or three soft blobs, each one colour, falling off to nothing. No picture changes after the first draw.
- Brightness and size follow a level from 0 to 1. On an iPhone the levels module writes it about ten times a second into a shared value on the UI runtime, with no JavaScript thread (`ArgoConversationLevelsModule.swift`, #2805). Something has to ease between those samples, or the light steps ten times a second.
- Thinking breathes on a three second loop. Quiet and resting draw once and nothing runs.

So the whole question is where the easing between samples runs: in the App's process every frame, or in the system's compositor.

## iOS

**Core Animation.** The render server is a separate process: the App commits a layer tree, and the server prepares and draws each frame ([Apple, Explore UI animation hitches and the render loop](https://developer.apple.com/videos/play/tech-talks/10855/)). During an animation "objects in the render tree perform the actual animations" and Core Animation "does all of the frame-by-frame drawing for you in hardware" ([Core Animation Programming Guide](https://developer.apple.com/library/archive/documentation/Cocoa/Conceptual/CoreAnimation_guide/CoreAnimationBasics/CoreAnimationBasics.html)). Inference: a `CABasicAnimation` on `opacity` or `transform` costs the App nothing per frame; no Apple page says so in those words.

Offscreen passes come from masks, shadows without a path, and visual effects ([Apple, Demystify and eliminate hitches in the render phase](https://developer.apple.com/videos/play/tech-talks/10857/)). One gradient layer has none of them.

**React Native already draws this layer.** Read here: React Native 0.88 turns `experimental_backgroundImage: radial-gradient(...)` into a `CAGradientLayer` of type radial (`React/Fabric/Utils/RCTRadialGradient.mm`). No native code is needed to get the layer.

**Reanimated.** Animating `opacity` and `transform` skips layout, but by default each frame still goes through the shadow tree. The flag `IOS_SYNCHRONOUSLY_UPDATE_UI_PROPS` applies them with no commit ([Reanimated, Performance](https://docs.swmansion.com/react-native-reanimated/docs/guides/performance/), [Feature flags](https://docs.swmansion.com/react-native-reanimated/docs/guides/feature-flags/)). Read here: 4.7.1 ships it off, with `IOS_CSS_CORE_ANIMATION` and `USE_ANIMATION_BACKEND` also off, and Argo sets no flag. Flags are fixed when the App is built.

**Skia 2.14.** Read here: a shared value reaches the canvas through a mapper on the UI runtime, then `requestRedraw()` hops to the main queue and draws there (`cpp/rnskia/RNSkView.h`, `apple/RNSkApplePlatformContext.mm`). The layer is a see-through `CAMetalLayer` (`apple/MetalWindowContext.mm`). A redraw happens only when a value changes, so a value that steps ten times a second gives a light that steps ten times a second unless something changes it every frame. Version 3 moves drawing off the main thread ([canvas docs, "How frames are produced"](https://github.com/Shopify/react-native-skia/blob/main/apps/docs/docs/canvas/canvas.md)); Argo is on 2.14. A blur filter adds offscreen passes on top (inference from [SkBlurEngine.h](https://github.com/google/skia/blob/main/src/core/SkBlurEngine.h); the docs give no timings).

**SwiftUI and Metal.** A `TimelineView` or a display link wakes the App every frame ([TimelineView](https://developer.apple.com/documentation/swiftui/timelineview), [CADisplayLink](https://developer.apple.com/documentation/quartzcore/cadisplaylink/preferredframeraterange)). A shader is called for every pixel and has no clock of its own, so SwiftUI must feed it time each frame ([WWDC24, Create custom visual effects with SwiftUI](https://developer.apple.com/videos/play/wwdc2024/10151/)). Both do per-frame work in the App that Core Animation does not (inference).

**The Siri glow library.** Most likely [jacobamobin/AppleIntelligenceGlowEffect](https://github.com/jacobamobin/AppleIntelligenceGlowEffect) (MIT, SwiftUI, copy the file in), or [Livsy90/IntelligenceGlow](https://github.com/Livsy90/IntelligenceGlow) (MIT, Swift package, iOS 17). Both draw a border round the screen from stacked gradient strokes with blur, and a timer makes new gradient stops a few times a second. The first one's own [performance guide](https://raw.githubusercontent.com/jacobamobin/AppleIntelligenceGlowEffect/main/PERFORMANCE_GUIDE.md) reports 40 to 60 percent CPU after its fixes and calls blur "very CPU-intensive in SwiftUI". Others: [tornikegomareli/Aurora](https://github.com/tornikegomareli/Aurora) and [didisouzacosta/GlowEffectKit](https://github.com/didisouzacosta/GlowEffectKit) (MIT, Metal shaders on a timeline). The licences allow use. None fits: they are screen borders, they run on the main thread, and they blur every frame. They are references for the look only.

**Glass.** Apple says only to use glass sparingly ([WWDC25, Meet Liquid Glass](https://developer.apple.com/videos/play/wwdc2025/219/)) and that a visual effect copies what is under it offscreen. Nothing says how often Liquid Glass samples again when the content beneath it changes. Inference: it must, each frame the light changes. Unmeasured.

**120 Hz.** An iPhone caps an App at 60 unless `CADisableMinimumFrameDurationOnPhone` is set ([Reanimated, Performance](https://docs.swmansion.com/react-native-reanimated/docs/guides/performance/)). Read here: Argo's built `Info.plist` has it set.

## Android

- Setting a View's `alpha`, `scaleX/Y` or `translationX/Y` does not run its draw code again; the RenderThread reuses the recorded display list. A hardware layer makes it a texture. Alpha on a large view doubles its fill, and the rule of thumb for overdraw is 2.5 screens of pixels a frame ([Android, Hardware acceleration](https://developer.android.com/develop/ui/views/graphics/hardware-accel)).
- Read here: React Native 0.88 draws the same `radial-gradient` background as an `android.graphics.RadialGradient` shader (`uimanager/style/RadialGradient.kt`).
- Reanimated commits the shadow tree each frame, for opacity and transform too. Expo measured 50 views on a Moto G8 Plus: 11.87 ms a frame with shared values, 3.14 ms with an `ObjectAnimator` ([Expo, The real cost of React Native animations](https://expo.dev/blog/the-real-cost-of-react-native-animations-benchmarking-every-approach)). `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS` skips the commit, and `ANDROID_CSS_PLATFORM_TRANSITIONS` runs a CSS transition as an `ObjectAnimator`; both ship off ([Feature flags](https://docs.swmansion.com/react-native-reanimated/docs/guides/feature-flags/)). Undertone is two views, not fifty.
- Skia: read here, a canvas is a `SurfaceView` only when `opaque`, and a `TextureView` otherwise (`src/views/types.ts`). A light under a card cannot be opaque. Margelo measured the `TextureView` path at 50 to 65 percent more RenderThread CPU on a cheap 120 Hz phone, with the GPU touching the canvas's pixels two to three times a frame ([Margelo, Profiling Skia and Reanimated on low-end Android](https://margelo.com/blog/profiling-skia-reanimated-low-end-android/)).
- `RuntimeShader` needs Android 13 and `RenderEffect` blur Android 12 ([AGSL](https://developer.android.com/develop/ui/views/graphics/agsl), [RenderEffect](https://developer.android.com/reference/android/graphics/RenderEffect)). A shader with a changing uniform draws again every frame, which a static gradient avoids (inference).
- Banding of a wide soft gradient in 8 bits: no primary source. Check by eye on a device.
- Android has no levels module yet (#2805 is iOS), so the light there follows the state, not the voice, until one exists.

## Web and desktop

- Only `transform` and `opacity` skip layout and paint, on an element with its own layer ([web.dev, Stick to compositor-only properties](https://web.dev/articles/stick-to-compositor-only-properties-and-manage-layer-count)). Such an animation keeps running while scripts hold the main thread ([Chrome, Hardware-accelerated animations](https://developer.chrome.com/blog/hardware-accelerated-animations)).
- Animating a blur radius is "very slow": a convolution for every pixel, every frame. Chrome's advice is to blur once and cross-fade with opacity ([Chrome, Animating a blur](https://developer.chrome.com/blog/animated-blur/)). Gradient stops, `box-shadow` and `@property` values paint every frame (inference from the compositor-only rule).
- `will-change` costs memory per layer and is a last resort ([MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/will-change)). Undertone needs it on two small elements.
- `backdrop-filter`: "may harm performance. Test it" ([web.dev](https://web.dev/articles/backdrop-filter)). Nothing says what blurring again costs when the content beneath changes. Unmeasured.
- Skia on the web is CanvasKit: 2.9 MB gzipped of WebAssembly and a WebGL context ([React Native Skia, Web](https://shopify.github.io/react-native-skia/docs/getting-started/web), [CanvasKit](https://skia.org/docs/user/modules/canvaskit/)). It also needs the fourth lazy loader of ADR-0017.
- Ten samples a second: write `opacity` and `transform` on the light's own element with a transition a little longer than the gap between samples, and the compositor eases between them (inference). A custom property on an ancestor would restyle everything under it.

## How the level reaches the light without JavaScript

| Way | JavaScript thread | UI thread | Compositor |
| --- | --- | --- | --- |
| A. Reanimated animated style on the gradient View, eased from the shared value | nothing | a worklet and a commit every frame while a voice sounds | one blended layer |
| B. A native view whose layers the levels module animates itself, one short Core Animation animation per sample | nothing | ten small transactions a second | eases every frame, one blended layer |
| C. Skia canvas with a radial gradient, value into a prop | nothing | a worklet and a Skia draw every frame | one small draw and a see-through Metal layer |

B is the least work in theory and needs native code per platform (Swift now, Kotlin when Android has levels). A needs none and shares one component across iOS, Android and the web. Which of A and B to ship depends on whether A's per-frame cost is measurable.

## Measuring

- iOS Simulator: `xctrace` Time Profiler gives CPU time per thread (JavaScript, main, any render thread). The simulator's GPU is the Mac's, so GPU numbers do not carry over, and Apple does not say whether the hitch instruments record on a simulator.
- Android emulator: `dumpsys gfxinfo <package> framestats` for frame times and janky frames, per-thread CPU from `top -H`. The host GPU again.
- Desktop: Electron's `contentTracing` gives frames presented and dropped, and CPU time for the page's main thread, its compositor thread, and the GPU process.
- No phone was used.

## Measurements

Every candidate draws the same two lights and follows the same made-up voice: a new level ten times a second, the person for four seconds, then the Agent for four.

### Desktop

Electron 44.5.1 on the built-in 120 Hz display of an M5 Pro MacBook, a 1280 by 800 window, ten seconds each, read from a `contentTracing` trace. CPU is thread time in milliseconds per second of wall time, so 10 is one percent of a core. The Mac's load was 27 to 48 during the runs, so read the frame counts as a floor.

| Candidate | Frames a second | Dropped | Page main thread | Page compositor | Display compositor | GPU process |
| --- | --- | --- | --- | --- | --- | --- |
| No light | 0 | 0 | 0 | 0 | 0 | 0 |
| CSS, under the frosted card | 120.1 | 0 | 9.1 | 12.1 | 33.4 | 53.9 |
| CSS, card not frosted | 120.3 | 0 | 10.2 | 12.3 | 17.6 | 10.3 |
| CanvasKit, under the frosted card | 120.2 | 0 | 49.1 | 18.5 | 40.0 | 96.2 |
| CanvasKit, card not frosted | 119.4 | 6 | 51.6 | 17.2 | 18.9 | 47.4 |
| CSS with a blur filter and width that change | 73.1 | 7, and one stall of 3.9 s | 24.8 | 14.9 | 26.0 | 52.5 |

With the page's main thread blocked for 150 ms of every 400:

| Candidate | Frames presented | Dropped | Longest gap |
| --- | --- | --- | --- |
| CSS | 876 | 0 | 111 ms |
| CanvasKit | 801 | 401 | 147 ms |

What the numbers say:

- CSS holds 120 frames a second with none dropped, for about one percent of a core on the page's main thread. That one percent is the ten style writes a second.
- CanvasKit costs five times the main thread and four to five times the GPU process of CSS without frost, and drops frames whenever the page is busy, because every frame is drawn from the main thread.
- A busy page cannot make the CSS light drop a frame. A late sample only holds the light at its last level until the next one arrives.
- The frost is the larger cost, not the light. Blurring the card's backdrop again each frame takes the GPU process from 10 to 54 ms a second. The light can avoid it by being drawn over the frost instead of under it.
- Animating a blur filter is as bad as Chrome says.

The prototype and its harness are not in the repository; the budget check that ships with the feature repeats the CSS measurement.
