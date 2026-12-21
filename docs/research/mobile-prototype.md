# How far the local Rust host runs Argo

17 December 2026. App revision `1dd85ba48ed250626aad988ad9d94e4f1f8be156`. Throwaway experiment. The links to local code refer to this Checkout.

The first useful extension is to preserve the React tree through layout and input. Changing the GPU backend alone would still leave the host dependent on the same screen-specific drawing commands.

[Paired Settings evidence](../../tools/mobile-prototype/PAIRED.md) supersedes the standalone storage and pairing limitations below for the typed-code path.

## Where the App runs

- [Argo's entry](../../apps/universal-app/index.js) imports Expo Router. The [prototype loader](../../tools/mobile-prototype/bridge.mjs) evaluates that file via esbuild in Node, intercepts Router registration, mounts the actual layouts and selects a limited set of routes. It supplies React 19, the RN Fabric JS renderer with a local shadow tree, aliases and substitute providers. The iOS platform value selects source branches. It supplies no iOS services.
- [React Native's render pipeline](https://reactnative.dev/architecture/render-pipeline) builds a C++ shadow tree, calculates layout during commit and mounts changes onto platform views. Here [each commit](../../tools/mobile-prototype/frame.mjs) flattens the tree into rows, positional callback IDs and text. [Rust](../../tools/mobile-prototype/main.rs) chooses coordinates and hit regions. [AppKit](../../tools/mobile-prototype/surface.m) draws the scene, receives input and captures the view. This proves a narrower interface than Fabric. Preserve parentage, stable node IDs and a commit generation so a delayed click cannot invoke a newer row's callback.
- [Hermes](https://reactnative.dev/docs/hermes) runs JavaScript. [JSI](https://github.com/facebook/react-native/blob/main/packages/react-native/ReactCommon/jsi/jsi/jsi.h) exposes C++ runtime operations including script evaluation and host functions. For an embedded experiment, bind the matching Hermes runtime behind a small C ABI and expose one scene commit function to JS. The current loader depends on Node's module hooks, filesystem and child process streams. Port the module graph and event dispatch before comparing engine times.
- [TurboModules](https://reactnative.dev/docs/turbo-native-modules-introduction) use typed specs, Codegen, registration and a platform implementation. [Expo autolinking](https://docs.expo.dev/modules/autolinking/) discovers modules during the build. [ArgoChannel's declaration](../../apps/universal-app/modules/argo-channel/expo-module.config.json) names Apple and Android implementations. A JS alias cannot establish that either loaded. Keep unsupported requests explicit. The prototype's Map and camera binding prove neither persistent storage nor permission delivery.

## Two local probes

Executed at the repository root with locked dependencies. The first compiled a constant to bytecode version 99 with a load of 42. It did not execute Hermes or load the App. The second measured a 51-point row at widths 361 and 288. The first matches the host's 393-point window with two 16-point margins.

```sh
printf 'globalThis.probe = 6 * 7;\n' | node_modules/.pnpm/hermes-compiler@*/node_modules/hermes-compiler/hermesc/osx-bin/hermesc -O -dump-bytecode -
node --input-type=module <<'JS'
import Yoga from './node_modules/.pnpm/yoga-layout@3.2.1/node_modules/yoga-layout/dist/src/index.js';
const root = Yoga.Node.create(), row = Yoga.Node.create();
root.setPadding(Yoga.EDGE_ALL, 16);
row.setHeight(51);
root.insertChild(row, 0);
for (const width of [393, 320]) {
  root.calculateLayout(width, 760, Yoga.DIRECTION_LTR);
  console.log(row.getComputedLayout());
}
root.freeRecursive();
JS
```

[Yoga's layout example](https://www.yogalayout.dev/docs/getting-started/laying-out-a-tree) computes boxes relative to each parent. Use the same resolved boxes for inspection, painting and hit testing. [External measurement](https://www.yogalayout.dev/docs/advanced/external-layout-systems) lets AppKit measure text under width constraints. Test wrapping and font changes before generalizing from the fixed row.

## Drawing and frame evidence

[Peach's engine description](https://peachsim.com/why#engine) distinguishes layout targets from the positions visible during animation. Start by retaining the last presented scene for hit testing. Compare identical captured commits with these upstream examples if redraws become expensive. Neither GPU example ran in this experiment.

- [Rust Skia's Metal window](https://github.com/rust-skia/rust-skia/blob/master/skia-safe/examples/metal-window/main.rs) shows how to draw a Skia surface backed by a Metal drawable on macOS with the Ganesh and Metal features.
- [wgpu examples](https://github.com/gfx-rs/wgpu/tree/trunk/examples) separate a windowed triangle from offscreen rendering. The latter can isolate rendering and readback costs. Neither example supplies React Native layout or text.

The present call in [surface.m](../../tools/mobile-prototype/surface.m) returns after AppKit display work. Report that timing separately from physical presentation. For a Metal backend, Apple's [presentation callback example](https://developer.apple.com/documentation/metal/mtldrawable/addpresentedhandler%28_%3A%29) measures successive displayed frames. [A zero timestamp](https://developer.apple.com/documentation/metal/mtldrawable/presentedtime) can also mean a dropped frame. Count these independently. Keep input-to-commit, capture cost and display intervals separate.

## What to compile

The [index](../../tools/mobile-prototype/sources.md) maps all 118 public documentation links to ranges in the [full text](https://peachsim.com/llms-full.txt) and lists the white paper headings. Public descriptions are design evidence. No Peach runtime was available locally for a controlled run. The CLI alone does not establish access. The vendor's reported package coverage for [React Native libraries](https://peachsim.com/docs/peach/react-native/coverage/libraries) says nothing conclusive about Argo's custom modules.

| Boundary | Evidence and trade-off | Local result |
|---|---|---|
| ARM64 host | [rustc code generation](https://rustc-dev-guide.rust-lang.org/backend/codegen.html) with LLVM, [Darwin target](https://doc.rust-lang.org/rustc/platform-support/apple-darwin.html). Keep view ownership on the main thread, copy strings and pixels before returning to Rust. | Optimized Rust, C ABI, Objective-C, Swift dynamic modules. No Wasm runtime for this path. |
| Rust deployed on iOS | [Device and simulator triples](https://doc.rust-lang.org/rustc/platform-support/apple-ios.html) require different builds. Export staticlib C symbols with explicit buffer ownership, [import a header](https://developer.apple.com/documentation/swift/importing-objective-c-into-swift) or generate bindings as in [UniFFI arithmetic](https://github.com/mozilla/uniffi-rs/tree/main/examples/arithmetic). | Proposed. Apple provides UIKit and system services on the target. Cross-compiling Rust supplies neither. |
| Rust deployed on Android | [NDK targets](https://doc.rust-lang.org/rustc/platform-support/android.html), cdylib per ABI, [JNI thread rules](https://developer.android.com/training/articles/perf-jni), [hello-jni](https://github.com/android/ndk-samples/tree/main/hello-jni). Batch calls and keep JNIEnv local to the attached thread. | Proposed. Local JVM uses a persistent binary pipe. No ART or Android services. |
| Portable components | [Peach compiler](https://peachsim.com/why#compiler) preserves 64-bit layouts, narrows at its browser boundary and handles dynamic dispatch. Its [SDK split](https://peachsim.com/why#loading) reuses framework code. [WASI components](https://doc.rust-lang.org/rustc/platform-support/wasm32-wasip2.html) and [Wasmtime AOT](https://docs.wasmtime.dev/examples-pre-compiling-wasm.html) could isolate pure logic. [Swift Wasm](https://www.swift.org/documentation/articles/wasm-getting-started.html) and [Kotlin Wasm](https://kotlinlang.org/docs/wasm-overview.html) still need foreign APIs and rendering. | Deferred. Avoid guest startup, memory copies and a second ABI until isolation justifies them. |
| Native components | SwiftUI can host source shared with iOS. [Compose Multiplatform](https://www.jetbrains.com/help/kotlin-multiplatform-dev/compose-multiplatform-and-jetpack-compose.html) shares Compose APIs. Kotlin compilation alone gives no Android framework. | Expo SwiftUI and Compose switches ran independently. SwiftUI uses a retained NSHostingView. The Compose peer runs the original SwitchContent under Skiko and transfers a 656×104 premultiplied BGRA region. Its JVM adds RSS and IPC. |
| Composition | [Peach engine](https://peachsim.com/why#engine) retains layers and separates model and presentation. Its [native port](https://peachsim.com/why#port) moves work out of the JS walk. | Keep native controls and damage tracking. Profile layout, copies and idle cost before a Metal or wgpu rewrite. No [intrinsics](https://doc.rust-lang.org/std/arch/index.html) or assembly without an identified CPU bottleneck. |

Prefer moving more contracts into the host over adding more screen-specific rows. Use Yoga boxes, a persistent node registry and a versioned native descriptor per supported view. Keep the Expo sources separately compilable. Replace the current hard-coded module selection with generated bindings checked against Expo module definitions. Introduce a matching Hermes runtime after the Node loader dependencies have been removed. Compare against the same input trace before accepting a faster backend.

## Glass

Argo's [BandCapsule](../../packages/client/src/features/frame/scaffold/band-capsule.tsx) wraps LiquidGlass with pill corners. [SystemGlassView](../../packages/kit/src/primitives/content/liquid-glass/liquid-glass.ios.tsx) resolves the style. [The renderer](../../packages/kit/src/primitives/content/liquid-glass/liquid-glass-renderer.tsx) handles transparency, theme and inheritance. Expo's installed expo-glass-effect 58.0.6 ios/GlassView.swift checks visibility and mounts [UIGlassEffect](https://developer.apple.com/documentation/uikit/uiglasseffect) through UIVisualEffectView during layout. That Swift source and GlassStyle.swift run here. The framework boundary maps regular style onto [NSGlassEffectView](https://developer.apple.com/documentation/appkit/nsglasseffectview). The first macOS compile failed at GlassView.swift:101 because CADisplayLink.init(target:selector:) is unavailable. The adapter creates a display link on NSScreen instead.

The [Peach case study](https://peachsim.com/why#glass) targets an interactive iOS 27 tab lens. It uses a continuous capsule distance field, backdrop sampling, refraction, rim highlights and separate springs for width and center. Its remaining tint and icon differences matter. Our noninteractive Argo pill uses a different effect. An independent matching compositor still needs backdrop capture below the target, correct scale and working color space, a blur pyramid, edge normals and displacement, continuous clipping, tint and highlight passes, presentation-time spring state, hit testing, accessibility and reduced-transparency fallbacks. The experiment delegates optics to the Mac compositor. Test moving edges, opacity, overscroll, nested glass and light/dark reuse before accepting a renderer. [Peach accuracy](https://peachsim.com/why#accuracy) motivates paired pixel regions, event assertions and motion traces. A still or a mean alone can hide displaced edges.

## Device contracts

| Argo call sites | What ran here | Vendor evidence and remaining checks |
|---|---|---|
| [Pairing](../../packages/client/src/screens/settings/servers/add/type-code-view.tsx), type-code-address, FieldGroup, [pinned keyboard](../../packages/kit/src/primitives/scaffolds/pinned-footer/pinned-footer-keyboard.native.tsx) | Mac keyDown for numeric input and native field editor for address. Real form state. iOS control showed numeric keyboard and accepted 2. | [Peach device settings](https://peachsim.com/docs/peach/device-state) include hardware keyboard. OS keyboard, focus transfer, IME composition, selection, autofill, keyboard avoidance, accessibility and inset behavior need separate iOS and Android checks. |
| [Add a Server](../../packages/client/src/screens/settings/servers/add/add-server-screen.tsx), [scanner](../../packages/client/src/screens/settings/servers/add/scan-camera.native.tsx) | Expo permission hook fixture, unknown → deny → grant → revoke → reset, back/QR configuration, synthetic invalid scan and camera mount error. No actual pairing, frames or OS prompt. | [Peach permissions and camera](https://peachsim.com/docs/peach/device-state) document status injection, once-only grants, video playback and injected scans. Restricted, limited, app resume, QR decode and live capture remain open. Test synthetic media first. Actual sensors and external Settings flows need authorized OS tests. |
| [Phone Conversation](../../packages/client/src/features/conversation/stores/phone-conversation-environment.native.ts), getUserMedia audio, expo-audio, WebRTC, argo-pcm-voice | No microphone or speaker access. [LevelCore](../../apps/universal-app/modules/argo-conversation-levels/ios/LevelCore.swift) and its Kotlin twin ran synthetic level and routing decisions. | Peach documents microphone permission. Equivalent audio hardware, acoustic echo cancellation, exact AVAudioSession and AudioManager route changes are undocumented in the reviewed corpus. Use deterministic PCM and interruption traces before explicit opt-in host passthrough. Verify capture, playback, interruption and latency on phones. |
| ArgoConversationLevelsModule.swift and .kt, built-in speaker, Bluetooth, wired, USB audio | Swift receiver-only override and Kotlin external-device exclusion. No direct USB transfer driver identified in this slice. | USB transfer and physical accessory routing undocumented. An emulator cannot establish actual accessory routing. Test attach, detach and focus loss on hardware with permission. |
| Local Expo modules argo-channel, apple-handoff, header-scroll, skeleton, voice-glow, screen-share, window-capture. Storage, notifications, URL handling and app lifecycle | Only scratch preference storage and synthetic route selection. No real Server, Keychain, Keystore, pushes, Handoff, WebRTC, background tasks or production connections. | Peach documents simulated push and location. Bespoke modules have no verified equivalent. Device trust, actual push delivery, secure hardware, paired state and protected capture need the appropriate OS, entitlements and consent. |

The inventory covers inspected routes and native modules. It is not an exhaustive runtime trace of signed-in Argo. Never promote a permission fixture to an OS grant or a successful build to behavior coverage.

## Agent boundary

[Peach CLI](https://peachsim.com/docs/peach/agents/cli) and [test bridge](https://peachsim.com/docs/peach/api/test-bridge) separate inspection, targeting and writes. The example bridge is browser-facing. This experiment uses [JSON Lines](https://jsonlines.org/) on inherited pipes with one writer and no listener. See [driver](../../tools/mobile-prototype/drive.py). Prefer a [Unix socket](https://nodejs.org/api/net.html#ipc-support) with per-instance ownership and a single write lease only when independent clients must reconnect. [MCP stdio](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) adds discovery and initialization. Wrap the same compound command if needed. [Appium](https://appium.io/docs/en/latest/quickstart/test-js/), [Maestro](https://docs.maestro.dev/get-started/quickstart) and [idb](https://github.com/facebook/idb) can supply external control traces where authorized. None were used to implement this runtime.

[Peach hosts](https://peachsim.com/why#hosts), [streaming](https://peachsim.com/why#streaming), [agent workflow](https://peachsim.com/why#agents), [gaps](https://peachsim.com/why#gaps), [related work](https://peachsim.com/why#related) and [method](https://peachsim.com/why#method) inform exclusions. No remote scene stream, general SDK, memory-image resume, browser target or vendor binary is required for the local native test. Rust reference [guidance](https://www.skills.sh/apollographql/skills/rust-best-practices) was consulted without global installation.
