# Argo · Local mobile simulator prototype

Revision `1dd85ba48ed250626aad988ad9d94e4f1f8be156` in an isolated Argo Checkout. **Partial native source execution.** The host builds and runs two Expo controls and a glass component on macOS. It cannot run an arbitrary iOS or Android app, supply the OS or reproduce all of Argo. [Architecture, evidence and API inventory](../../docs/research/mobile-prototype.md) · [Peach public source index](sources.md).

**iOS now runs on real UIKit: [ios-layout](ios-layout/README.md).** The Swift modes below (`--composer`, `--glass`, the paired picker) draw with AppKit and look like a Mac. They are kept for the hand-drawn host's checks and are not a picture of iOS. [ios-argo](ios-argo/README.md) was an earlier probe on the same UIKit host and is superseded.

[Android Expo permission service and camera hook](permissions/README.md)

[Android Kotlin lifecycle on the hybrid host](android-state/README.md)

[Two-app switching and memory warnings](benchmarks/DEVICE.md) · [Argo and Arena accessibility](benchmarks/ACCESSIBILITY.md)

[Live agent trials and control blockers](benchmarks/README.md) · [Arena entry, native Yoga layout and video](arena/README.md)

[Native field source inventory and tests](input/README.md) · [Matched acceptance matrix](benchmarks/ACCEPTANCE.md)

## Paired workload

[Real pairing, native Settings action, recording, timings and limitations](PAIRED.md). Use the pair-local Run and `bash tools/mobile-prototype/pair-proof.sh`. The standalone modes below are separate diagnostics.

## Run

From the repository root, use `bash tools/mobile-prototype/proof.sh` for a local build, interactions, assertions, captures and benchmarks. It never starts the Apple control. For an interactive launch or a smaller test choose one command below.

```sh
cd tools/mobile-prototype
bash run.sh                         # unpaired Add a Server
bash run.sh --composer              # Expo SwiftUI toggle
bash run.sh --compose               # Expo Kotlin switch
bash run.sh --glass                 # Argo BandCapsule fixture
bash run.sh --agent < flow.jsonl
bash run.sh --agent < camera.jsonl
bash run.sh --composer --agent < toggle.jsonl
bash run.sh --compose --agent < toggle.jsonl
bash run.sh --glass --agent < glass.jsonl
python3 repeat.py                   # no captures, five processes per native path
```

Requires the locked Workspace dependencies, Node 24, Python 3, Apple Silicon Mac with macOS 26+ and full Xcode, rustc on PATH or RUSTC, ffmpeg and ffprobe. This Checkout uses a temporary local rustc 1.100.1 symlink under .local. Repoint RUSTC if that temporary toolchain expires. Android tests use Android Studio's bundled JVM and Kotlin compiler plus a cached Gradle 9.4.1 distribution. First Compose resolution fetches public artifacts from Maven Central and Google into an isolated Gradle home. Subsequent launches reuse them. Builds and interactive windows require local execution outside restricted compiler and GUI sandboxes. Captures for hosted layers require existing screen recording access and target only the prototype window number. The harness checks access without requesting it. Use synthetic inputs only. Run one proof at a time because file names are reused. Results stay in ignored `.local/`. No remote Server, listener, production credentials or actual camera or audio device is needed.

## What executes

1. Rust owns the event loop, commit generations, scene geometry, input dispatch and peer lifetime. Objective-C owns NSApplication, the window and native events. Node loads [Argo's real package entry](../../apps/universal-app/index.js), transpiles TSX on demand with esbuild and runs React 19.3 in V8 with the installed React Native Fabric JS renderer and a local shadow tree. The source log lists every loaded application module. It reaches both layouts, iOS navigation host, native-frame, iPad decision and reachable-route guard.
2. Default PairRoute runs real AddServerScreen, ScanCodeView, TypeCodeView, address field, pairing contracts and TanStack form state. The host draws the surrounding layout and digit boxes. It directs synthetic numeric keyDown events to the view and uses the AppKit field editor for the address. There is no mobile keyboard. Continue goes through Argo's request handler and receives a deterministic denial. Grant mounts the actual scan-camera.native component. The agent sends an invalid QR payload and a mount error to its callbacks. Argo displays refusal and error notices, then handles revocation and reset. CameraView is an explicit placeholder. The pairing reader always refuses. Connect and Open Settings are unavailable.
3. In Composer mode the guard uses a synthetic connected state. The host bounds Stack routing to the actual Composer settings route. Argo's FieldToggle runs the installed @expo/ui 58.0.22 universal Switch. On the Swift path its iOS wrapper calls the original SwiftUI Toggle JS wrapper. The compiler consumes ios/Toggle/ToggleView.swift unchanged. An NSHostingView renders its SwiftUI Toggle with macOS switch style. In-process mouse down/up hit that control. The Swift Binding setter emits onIsOnChange through a small dispatcher, then the actual JS wrapper calls Argo's preference handler. The driver requires the event log, state change and scratch write.
4. The Android mode selects the Android Switch wrapper and its Compose Switch JS wrapper for this field only. The surrounding navigation still selects iOS. Kotlin compiles Expo's unchanged android/src/main/java/expo/modules/ui/SwitchView.kt with the Compose plugin. The labeled wrapper gives its parent Row responsibility for input. The adapter maps that subset to a Compose Row with toggleable and renders the real SwitchContent with nativeClickable false. A local persistent JVM sends touch press/release into ImageComposeScene. Compose returns the change, and the JS row handler updates Argo. Skiko renders the component to a binary pixel region. A deterministic virtual frame clock advances by 16.67 ms until invalidations stop, capped at 120 passes. This measures compute and round-trip time, not real-time Android animation. No Android SDK renderer or device runs here.
5. The glass mode explicitly replaces ScanCodeView with [a shared test scene](glass.mjs). Argo BandCapsule, CapsulePlace, iOS LiquidGlass and transparency store produce the props. The host compiles the original Expo GlassView.swift and GlassStyle.swift. Its mount guard checks the backing view, radius, bounds, visibility and window. UIVisualEffectView and UIGlassEffect are local adapter types backed by NSGlassEffectView. A real Mac display link drives the 32-step motion through Rust and React. The trigger and striped backdrop are fixture elements. Only the Apple control uses real UIKit.

### Substitution ledger

- [bridge](bridge.mjs), [modules](modules.mjs), [camera](camera.mjs) and [Fabric adapter](fabric.mjs) are the authoritative module and hook bindings. Expo Router registration, Slot, Stack, Protected, search params and navigation are restricted. No full Metro bootstrap, Expo dev client, Storybook, CSS engine, status bar, gesture recognizers, native screens, safe areas, keyboard controller, portals, symbols, notifications, orientation, wake, text scale, restoration, background hook, server listeners or toast service. Theme and accessibility are fixtures, iOS 26 phone and LTR are declared, reduced transparency resolves false. The query provider is real. In standalone modes AsyncStorage is a process Map. Server scope, Agent, models and auto-compact values are synthetic.
- [frame](frame.mjs) flattens selected views. Screen, footer, text, empty state, code scanner chrome, button, picker, code and address wrappers have limited adapters. Paired Auto-compact uses the [Expo Swift picker on macOS](benchmarks/PICKER.md). Unsupported imports fail closed in the application loader, but unrecognized structural wrappers may flatten away. Missing styles and omitted views mean general rendering fails acceptance. No C++ Fabric, TurboModules, JSI, embedded Hermes, full Yoga layout or arbitrary Expo registration.
- [Swift shims](swift/) provide ExpoView, record fields, observable props, event dispatcher, RCTI18nUtil, view lifecycle, corners and display link. Only a single labeled controlled toggle and regular untinted noninteractive uniform glass are supported. Initial none suppresses the effect. [Opaque capsule fill](#reduce-transparency-on-bandcapsule) is supported in the glass scene. Card shadows, RTL, clear glass, interactive lens and animated style updates are unverified or rejected. [Kotlin shims](kotlin/) provide annotations, empty scope, absent slots, null colors, no custom switch modifiers and a labeled row. No native Android Context, services or general modifier interpreter.
- The actual App entry runs with these bindings. The independent host can pair in --paired mode. It cannot open a real Session or sign in. Apple and Android OS guarantees are outside this proof.

## Agent protocol and results

One long-lived process per client. Write a JSON object and newline per operation, read one result. Launch accepts an until predicate. Inspect returns a compact screen and keyed children. Tap or type accepts target, optional at generation, until and timeout_ms. A response contains a newer matching painted state for a tap, or the requested input value for type. Wait accepts after and until. Conditions support id, value, enabled, contains and all. The driver applies set/remove or a full tree on screen change. The last 32 generations support since. Keys derive from roles and labels or known field names. A renamed label may change its key. Duplicate keys fail. Logs, errors, fixture, permission and screenshot are separate operations. No arbitrary code or shell requests. Typed codes accept at most six digits and addresses accept a restricted ASCII subset. Stable screenshots cost separate window captures. Semantic readiness does not guarantee optical presentation.

Measured 17 December 2026 on Apple M5 Pro, 18 cores, 48 GiB, macOS 27.2.1, Node 24.22.2, Swift 6.4.2. Shared host, operating system caches intact. Median and nearest-rank p95 in milliseconds. These wall times exclude model inference and external tool scheduling. No Terra run. Raw [native samples](.local/native.json), [pairing samples](.local/agent-metrics.json), [launch samples](.local/measurements.json).

| Real Follow-up suggestions switch | SwiftUI | Compose |
|---|---:|---:|
| Launch to enabled inspectable control, n=5 | 588 / 746 | 1699 / 2247 |
| RSS snapshot MiB, n=5 | 236.5 / 239.1 | 326.3 / 346.6 |
| Inspect → tap → expected value and enabled → inspect result, n=250 | 5.61 / 9.70 | 21.93 / 54.66 |
| Action with postcondition and diff alone | 5.30 / 9.07 | 21.45 / 53.49 |
| Service inside agent, includes engine and internal pipes | 5.04 / 8.43 | 21.27 / 51.50 |
| Pre-read plus residual client and IPC time | 0.44 / 2.17 | 0.54 / 2.21 |
| Median action request / reply bytes | 137 / 148 | 137 / 150 |

Five fresh processes per path in alternating order. Two initial actions per process excluded, then 50 on/off actions each. A separate inspect adds 677 or 678 median bytes. RSS sums ps snapshots for the agent, host and descendants including esbuild and the JVM where used. Shared pages may double count. WindowServer and GPU memory are excluded. A separate single-process 50-action trial before and after replacing PNG/base64 with raw pixels measured Compose medians of 20.38 and 11.18 ms. The longer series demonstrates substantial variance. No reliable speedup established.

Pairing build 4034 ms for Swift shims, Swift components, Objective-C and Rust with cached SDK modules. Kotlin build excluded. First process after build 339 ms. Five additional process launches 165 / 260 ms to the first actionable Add a Server commit, JS process reload with retained window 123 / 180 ms, RSS 191.0 / 191.3 MiB excluding Python. The 100 internal action samples measured 0.90 / 1.66 ms and 0.54 / 0.88 ms synchronous paint. These are diagnostic rows.

The pairing driver took 214 ms to launch and 110 ms for its first four-action flow. It then rotated 50 repetitions per mode on the same process. Enter code instead → type 2 → replace address with localhost:4000 → Scan instead. Per mode 100 taps and 100 type operations. The action includes client encode, condition wait, decode and merge. No fixed delay.

| Mode | Tap p50 / p95 | Type p50 / p95 | Whole flow p50 / p95 | Median request / response bytes |
|---|---:|---:|---:|---:|
| Last observation plus diff | 1.95 / 3.00 | 3.27 / 8.81 | 11.23 / 16.18 | 97 / 252 |
| Full response | 2.05 / 2.96 | 2.10 / 8.60 | 10.84 / 15.65 | 110 / 508 |
| Explicit inspect before action | 2.03 / 3.08 | 2.38 / 8.82 | 11.01 / 14.85 | 124 / 758 |

Diff service 1.95 / 8.52 ms. Outside service 0.073 / 0.152 ms including codec and pipe overhead. One optional pairing screenshot 8.81 ms. Stale actions, missing target and impossible condition tests returned defined errors. The diff saves bytes. No consistent wall-time advantage over full responses here.

## Matched evidence and failures

[SwiftUI on](.local/toggle-on.png) · [off](.local/toggle-off.png) · [Compose on](.local/compose-on.png) · [off](.local/compose-off.png) · [Pairing input](.local/flow.png) · [camera denial](.local/camera.png) · [camera transitions](.local/camera.jsonl). The labels, fonts, spacing and native switch styles visibly differ across hosts. No matched mobile reference for these switches was collected. Do not infer device parity.

[Glass measurements](.local/glass-metrics.json) · [RGB results](.local/rgb.json) · [iOS events](.local/ios-timing.json) · [iOS video](.local/motion.mov) · [paired positions](.local/matched.json). The test uses a 240×80 pt pill over a 320×160 pt scene. Focus changes the Mac material. Compare.py converts embedded profiles to sRGB, registers the colored region, averages 2×2 or 3×3 pixels per logical point and applies a 40 pt circular-end capsule mask. Error is mean absolute channel difference out of 255. A point is off if any RGB channel differs by more than 12. These are regional logical-point scores, not vendor full-frame scores.

| Same fixture | Mac capture | iOS capture | Capsule error | Off | Backdrop error |
|---|---|---|---:|---:|---:|
| Light | [Mac](.local/mac-regular.png) | [iOS](.local/ios-regular.png) | 3.46 | 17.92% | 0.40 |
| Reversed | [Mac](.local/mac-reversed.png) | [iOS](.local/ios-reversed.png) | 6.28 | 31.51% | 0.59 |
| Dark, moved | [Mac](.local/mac-dark.png) | [iOS](.local/ios-dark.png) | 10.69 | 46.85% | 0.83 |
| Dark, reversed | [Mac](.local/mac-night.png) | [iOS](.local/ios-night.png) | 9.78 | 43.87% | 0.83 |

**Visual parity failed.** Dark error varied from 4.12 to 10.69 across runs. Inactive window chrome coincided with worse results. Focus was not controlled. Captures require two consecutive matching decoded images. This can still miss a delayed transition. One earlier capture failed to stabilize when comparing file hashes. The current check uses decoded pixels. Repeated timing runs omit screenshots.

[Motion comparison](motion_compare.py) uses the retained 1206×2622 control recording and 786×1584 Mac window snapshots. At the center line the first blue-channel drop greater than 22 from stripe blue estimates the leading edge. Match by edge coordinate, not elapsed time. Four unique pairs at x=45, 56, 66 and 71 pt had errors 4.10, 4.12, 3.76 and 3.64 with 19.77%, 19.71%, 16.34% and 14.34% off. Example [Mac moving](.local/motion-1.png) and [iOS frame 41](.local/ios-motion-41.png). A fifth capture repeated the endpoint. H.264 compression and color conversion affect the comparison. Capture overhead spans multiple frames. Reproduce with `python3 motion_compare.py` against the stored recording. No frame-perfect claim.

- Mac, six 32-callback motions, 186 intervals, p50/p95 8.33/8.43 ms. iOS control, one 32-callback motion, 31 intervals, 16.67/16.70 ms. These are JS callback intervals. Different display rates and one point per callback mean different motion durations.
- Press handler to first layout effect and next animation callback had Mac medians 0.18 and 6.32 ms for 22 recorded callbacks. Only 22 of 24 had been logged before the final read. Corresponding iOS medians were 4.51 and 16.73 ms for four presses. These exclude event delivery to JS and do not establish GPU presentation.
- Mac API tap to required painted state, 20 actions after one four-action warmup cycle, 2.16/262.74 ms. The long tail includes five deliberate moves waiting for x=72. Last synchronous paint 0.46/1.02 ms. No comparable iOS agent RPC latency or GPU timestamp was captured.

## Separate Apple reference

The isolated Run configurations in .argo/run.json disable dotenv, telemetry, server URL and pair links and select app.argo.dev. Use Argo Run and Simulator operations only. Start ios-prototype for stock Argo or glass-control for the Metro fixture. Select the corresponding candidate from simulator.status and acquire simulator.lease for this Session before each use. Pass its UDID to simulator.play and any capture. Never choose a device implicitly. [Launch helper](../ios-prototype/launch.mjs) implements the stock sequence. Only its bundle preflight was separately tested. Play itself ran through Argo Operations. The glass Run changes the ScanCodeView resolution for the control only.

Apple Simulator iOS 27.2, same revision, stock development client. Fresh Play took roughly seven minutes including dependency setup, build, install and launch. An initial Metro prefetch took 15.97 s, 8075 modules and 43,931,680 bytes. [Initial](.local/ios-initial.png) → [keyboard](.local/ios-code.png) → [digit](.local/ios-digit.png). The captures show header/status and keyboard/footer overlap. Two reload recordings [A](.local/control.mov) and [B](.local/reload.mov) gave 3.420 and 3.367 s from the prior screen disappearing to the first Add a Server frame. Frame indices 25→106 and 25→100, zero based. Visible press feedback to Enter code took approximately 97 and 102 ms. First demonstrated navigation was 10.33 and 8.04 s after disappearance including human/tool delay. These upper bounds cannot be compared with synthetic host readiness. No production data or paired phone was used.

A blank early glass control produced [a Hermes warning](.local/glass-hermes.log) about missing --color-content. Argo src/lib/window-background.ts:11 asks Uniwind useCSSVariable, whose hook reports a missing variable. React Native 0.88.1 Libraries/LogBox/Data/LogBoxData.js:224–231 and 531–555 generate “Open debugger to view warnings.” once on the first applicable warning with no active debugger. The banner itself was not verified in a capture. Moving Metro to the app directory and isolating the loader/cache restored the screen. [Later console attachment](.local/glass-fixed-hermes.log) captured no warnings. Dev Storybook's local WebsocketTransport error was a log, separate from that warning. No warning filter was applied.

## Comparability

[Peach's figures 17–20](https://peachsim.com/why#performance) are vendor-reported. Cold open to first paint 0.95 s, preinstalled iOS 26.4 boot 23 s and a warm four-screen Bluesky flow 9.9 s are different workloads and readiness definitions. The headline lacks a matched machine, cache policy, sample count and statistic. Its Chromium 149 M3 Ultra comparison reports medians of three interleaved runs per build, postboot RSS 694 to 1067 MB, idle CPU 520 to 39 ms per two seconds and refresh coverage 44.9% to 75.3%. Its Mac Studio 12 s glass trace at 120 Hz reports 1.75 ms mean compositor work and 9.89 ms p95 displayed interval. Our CPU display call and JS callback cadence cannot substitute for either. No local Peach runtime or matched speed ratio.

All evidence is local and regenerated files may differ. The [research note](../../docs/research/mobile-prototype.md) records the missing framework, OS and hardware checks.

## Reduce Transparency on BandCapsule

Run `bash pin.sh python3 benchmarks/transparency.py` here. For the persistent glass agent, wait for glass = regular, then issue `{"op":"reduceTransparency","enabled":true,"at":2}` with the current inspected frame. This operates on one local test scene. It does not modify macOS or a phone.

The fixture replaces ScanCodeView and supplies a striped moving test backdrop. The Argo BandCapsule and iOS LiquidGlass component, store, accessibility subscription and renderer come from 1dd85ba48ed250626aad988ad9d94e4f1f8be156. [Native adapter](lifecycle/Motion.mm) posts the private notification to unchanged RCTAccessibilityManager.mm and checks its getter and device event. [JS bridge](lifecycle/bridge.mjs) supplies the cached getter and passes the event through React Native AccessibilityInfo.js. Argo changes the mounted Expo GlassView.swift props to none with rounded-full bg-card shadow-card and restores regular when disabled. The agent waits for the actual prop change. Unchanged requests wait for explicit suppression.

[Swift mounting](swift/Entry.swift) maps the two observed bg-card tokens to an AppKit NSBox, white and neutral-900 (#171717). The rounded opaque fill sits above the disabled effect in this empty capsule. No general Uniwind resolution, shadow-card, web-prefixed styles, child layering or UIKit glass fidelity is established. The initial [incorrect light capture](.local/matched/transparency-1sxseqe8/opaque-0.png) had RGB 28 inside the capsule. A background below the hidden glass also failed. The final test checks 5,040 interior pixels per capture. Every sampled light pixel was RGB 255 and every dark pixel RGB 23 in each channel, unchanged when the exterior stripe sample changed. The dark scene moves the capsule from x 40 to 72 via display link.

[Light](.local/matched/transparency-kpo1sljq/opaque-0.png) · [Reversed](.local/matched/transparency-kpo1sljq/opaque-1.png) · [Dark](.local/matched/transparency-kpo1sljq/opaque-2.png) · [Dark reversed](.local/matched/transparency-kpo1sljq/opaque-3.png) · [Sources and events](.local/matched/transparency-kpo1sljq/trace.json) · [Raw samples](.local/matched/transparency-kpo1sljq/raw.jsonl) · [Navigation regression](.local/matched/settings-stack-kolvqxcc/samples.jsonl)

These are in-process view captures. Window-only screencapture failed twice with “could not create image from window”. The regular-effect view snapshot looks solid and cannot measure backdrop refraction. No matching iOS accessibility capture or Android result.

One scripted run on M5 Pro, 48 GiB, macOS 27.2.1. Median request write to parsed semantic reply was 1.520 ms for 16 live changes, full replies 450–553 bytes, and 0.241 ms for four duplicates. All 16 changes reached both native and JS listeners. No extra notification occurred for duplicates. Excludes prior inspect, screenshot, model dispatch and physical presentation. First launch included compilation and is excluded. No p95 or platform speed comparison.

## Compositor capture and background response

Request `{"op":"screenshot","source":"compositor","timeout_ms":7000}` from the Mac Argo host. [Native implementation](navigation/Compositor.inc) queries only the current process, selects its own visible NSWindow by number, excludes pointer and shadows, and calls SCScreenshotManager with a desktop-independent window filter. Capture errors do not return a cached file or substitute the view snapshot. No Android or Arena implementation. The earlier screenshot modes remain separate.

The new path compiled and found the owned window. ScreenCaptureKit returned SCStreamErrorInternalError (-3811) on capture. The console lock flag was true. This establishes the lock and failure, without establishing the lock as the sole cause. The revised code returned `compositor unavailable: session locked` before capture. A successful new capture remains unverified. Once the local desktop is unlocked, run `bash pin.sh python3 backdrop.py --capture` here. That checks a fresh Mac run against the saved iOS controls. It requires two consecutive identical decoded images within 12 attempts for each scene, plus exact dimensions. No Simulator action is involved.

### What the saved controls show

`python3 backdrop.py --saved` replays the earlier BandCapsule captures above, before the current host changes. [Images and source hashes](.local/matched/backdrop-z74gmp2h/result.json) · [analysis](backdrop.py). Mac 786×1584 at 2× and iOS 1206×2622 at 3×. One pair per platform per theme, original stripe order then reversed. Light uses x=40, dark uses x=72 after movement. The registration and sRGB averaging are shared with [compare.py](compare.py). The core uses the capsule inset by eight logical points. The rim is the remaining interior. For each channel of each logical point compute reversed minus original, then average absolute changes and absolute differences between those signed changes. Units are sRGB levels out of 255.

| Theme and region | Mac change | iOS change | Mean absolute difference in response |
|---|---:|---:|---:|
| Light core | 33.452 | 35.230 | 7.872 |
| Light rim | 36.131 | 36.227 | 10.543 |
| Light outside | 60.252 | 59.926 | 0.647 |
| Dark core | 51.942 | 51.055 | 5.711 |
| Dark rim | 50.559 | 48.117 | 7.887 |
| Dark outside | 60.204 | 59.881 | 0.699 |

Both surfaces respond to the backdrop. Similar mean changes hide spatial differences, especially around the rim. The checks reject gross backdrop misregistration and a flat core. They cannot establish refraction accuracy, temporal behavior or parity. Mac window focus was uncontrolled in these saved samples. There is no new matched iOS run.
