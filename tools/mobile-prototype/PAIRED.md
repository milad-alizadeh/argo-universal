# Paired Settings proof

Use Argo Runs to restart **pair-local** for this Checkout. Wait for ready. From the repository root run `bash tools/mobile-prototype/pair-proof.sh` once per fresh Run. It rebuilds the transport bundles and native host, pairs once, records the action, closes the host, reconnects and checks the saved preference before 50 alternating actions. Requires the local toolchain listed in README, ffmpeg at /opt/homebrew/bin and existing window capture access. A subsequent `bash tools/mobile-prototype/run.sh --paired --agent` can reuse the Device while this Run lives. Restarting the Run selects a new private home. Keep .local private, including previous test homes, tickets and Device Keys. Stop the Run through Argo when finished.

## Evidence

[Settings](.local/paired-settings.png) · [Before](.local/paired-before.png) · [After](.local/paired-after.png) · [Window recording](.local/paired.mp4) · [Capture times](.local/paired-capture-ms.json) · [Before tree](.local/paired-before.json) · [After tree](.local/paired-after.json) · [Source and callbacks](.local/paired-trace.json) · [Raw samples](.local/paired-times.json)

Argo Universal 1dd85ba48ed250626aad988ad9d94e4f1f8be156, M5 Pro, 18 cores, 48 GiB, arm64 macOS 27.2.1, Node 24.22.2. Single fresh-process run after rebuild, filesystem caches uncontrolled. Server already ready on 127.0.0.1:4121. Network bundling took 122 ms and the native rebuild took 6176 ms. Swift warned about explicit Selector construction in Expo GlassView.swift at line 47.

| Step | Wall ms |
| --- | ---: |
| Spawn through actionable Add a Server | 1074.794 |
| Enter code instead | 4.644 |
| Type address / code | 33.725 / 16.460 |
| Connect through Waiting for approval | 117.318 |
| Owner Allow RPC / wait for authenticated Settings | 4.986 / 21.573 |
| Total spawn through Settings including ticket and subscription | 1292.647 |
| Open Composer through switch and Auto-compact present | 44.593 |
| Recorded native toggle on to off | 7.932 |
| Second process through authenticated Settings | 365.174 |
| Reopen Composer with saved off value | 36.435 |

The recorded tap returned frame 17, 149 bytes, 7734 µs agent time and 1288 µs paint. Only the switch value changed. Expo ToggleView.onIsOnChange emitted 0, RN delivered topIsOnChange on tag 86 and Argo saved follow-up-suggestions. The video uses 28 window captures over 2.72 s with capture-start timestamps quantized by ffmpeg. It cannot establish display cadence.

The second process completed 50 sequential switches in 211.493 ms. Each call uses the previous observation, taps by ID, waits for the expected value and returns a checked diff. Nearest-rank p50 / p95 were 3.959 / 8.293 ms driver wall, 3.818 / 7.152 ms agent service, 972 / 1119 µs Rust paint and 148 / 149 JSONL response bytes. Driver wall includes pipe I/O through receiving the response line. Service starts after request receipt. Paint covers host work before semantic publication, excluding display presentation. No model, screenshot, recording or fixed delay in the warm sample. Summed ps RSS after warm actions was 281840 KiB (Python 21920, Rust including SwiftUI 100528, Node 159392). Shared pages can count twice. Excludes test driver and Server. These samples have no matched Apple, Android, Arena Mobile or Peach baseline.

## Boundaries

- [Run](server.sh) starts the repository's [development fixture Engine](../../apps/server/mocks/e2e-engine.ts) with composeEngine, a fresh database, empty registry, isolated HOME and no projects. [Driver](proof-pair.mjs) uses the repository's loopback Server Device helper to mint, subscribe and allow only the random test claim. Neither the ticket nor typed field contents are saved in the result files.
- [Loader](bridge.mjs) runs apps/universal-app/index.js, layouts and the protected route check. [Bindings](paired.mjs) use the actual Servers store, usePairServer, typed-code exchange, channel and tRPC queries. [Transport](network-build.mjs) uses Argo's JS cryptography and Node WebSocket on loopback. [Device](local-device.mjs) supplies X25519 key storage and AsyncStorage as private files, [AppState transitions](lifecycle/README.md), test identity and no discovery. No native ArgoChannel, Keychain, real camera or OS permissions.
- A restricted frame selects Settings after encrypted system.info and the three Server count queries. [Settings bindings](settings.mjs) mount SettingsListScreen with the app’s actual connection, list and navigation hooks. The host handles router.navigate for Composer only, mounts the [installed Expo Swift Button](benchmarks/DISCLOSURE.md) and adapts row content, alerts and layout, and omits theme, text size and notifications. See the [repeated trials](benchmarks/STOCK.md#0202-utc-refresh). Tapping Composer opens the real route and ComposerDetailScreen with real preference and query hooks. The [additional Auto-compact trial](benchmarks/PICKER.md) now uses the installed Expo Swift picker alongside the native toggle.
- Installed ReactFabric-prod.js runs in Node with a [JS shadow tree and direct event adapter](fabric.mjs). The host flattens rows and uses AppKit around the unmodified Expo ToggleView.swift compiled against macOS SwiftUI with local module shims. This establishes source execution and callbacks. iOS visuals, UIKit, C++ Fabric, Yoga, Hermes, full routing and Android behavior remain outside this result.

## Appearance on the paired test phone

With the existing private pair-local Run ready and paired, run `bash pin.sh python3 benchmarks/appearance.py` from tools/mobile-prototype. Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156. Each trial keeps the encrypted loopback connection configuration and maps only the theme-choice AsyncStorage key to a unique test file. The test does not change the Mac's appearance or the retained phone's normal theme. The original paired benchmark continues to omit the theme section unless PROBE_APPEARANCE is supplied.

[Argo theme row](../../packages/client/src/screens/settings/settings-list/settings-list-theme.tsx), [choice and restoration hooks](../../packages/client/src/features/settings/hooks/use-theme-choice.ts), [store](../../packages/client/src/features/settings/stores/theme-choice.ts) and the startup gate in apps/universal-app/src/app/_layout.tsx execute from the pinned tree. The installed Expo SwiftUI Picker uses the same menu transport as [Auto-compact](benchmarks/PICKER.md). The host adapts the RowTitle slot to text and omits its leading icon. Composer is the only navigable disclosure. Notifications remains unavailable. The first attempt [showed Light in a dark window](.local/matched/appearance-jqy196z7/1-dark.png) even though the callback, accessibility metadata and storage already said Dark. [Swift hosting](swift/Picker.swift) now remounts the picker when its controlled selection changes. Each selection must match a fresh launch including the rendered label.

[JS binding](appearance.mjs) supplies a reactive Uniwind substitute. On a Settings or Composer frame the Rust host sends the selected style to the unchanged installed React/CoreModules/RCTAppearance.mm (SHA-256 80888629130527a54ab387c9fd20a0011413f09ff20fc38a0d9f092bea1e9623). [Compatibility code](lifecycle/Appearance.inc) supplies a private window, one connected scene, style conversion, trait notification and a fixed light system preference. RN iterates the windows and chooses the effective color. It emits appearanceChanged only for effective changes. The host records those events and reads getColorScheme for the SwiftUI environment and Mac surface colors. There is no TurboModule event delivery to JS here. The mixed AppKit and SwiftUI result does not establish UIKit appearance, live OS trait propagation, Liquid Glass fidelity or Android support.

[Light](.local/matched/appearance-iact2uvb/1-light.png) · [Dark](.local/matched/appearance-iact2uvb/2-dark.png) · [Dark relaunch](.local/matched/appearance-iact2uvb/3-dark.png) · [Composer](.local/matched/appearance-iact2uvb/composer-dark.png) · [Restored System](.local/matched/appearance-iact2uvb/5-system.png) · [Selection trace](.local/matched/appearance-iact2uvb/2.json) · [Navigation trace](.local/matched/appearance-iact2uvb/3.json).

| Request | [Trial A](.local/matched/appearance-mfx4sm4i/raw.jsonl) ms | [Trial B](.local/matched/appearance-hau20qwu/raw.jsonl) ms | [Trial C](.local/matched/appearance-iact2uvb/raw.jsonl) ms | Median ms |
|---|---:|---:|---:|---:|
| First launch to Settings picker | 468.18 | 484.85 | 516.92 | 484.85 |
| System to Light | 300.27 | 286.13 | 291.31 | 291.31 |
| Light to Dark | 290.68 | 290.14 | 287.04 | 290.14 |
| Launch with Dark stored | 393.72 | 425.86 | 393.11 | 393.72 |
| Dark Settings to Composer | 467.68 | 466.48 | 466.85 | 466.85 |
| Back to Settings | 376.93 | 394.14 | 404.30 | 394.14 |
| Dark to System | 304.59 | 290.94 | 303.28 | 303.28 |

M5 Pro, 48 GiB, macOS 27.2.1. Five fresh processes per trial with warm build caches and an already running local Server. Each operation above has three samples. Script write through parsed semantic response, excluding build, model dispatch, subsequent accessibility inspection and capture. Launch starts the host via the agent. Menu times include local NSMenu tracking. No p95 or matched mobile comparison.

### Live system appearance on paired Argo

Run `bash pin.sh python3 benchmarks/appearance.py` here with the private pair-local Run ready. Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156. This extends the fixed light experiment above. The agent sends `{"op":"systemAppearance","at":<current frame>,"value":"dark"}` with the current numeric frame. Only the prototype window's simulated trait changes. The [trait adapter](lifecycle/Appearance.inc) delivers a notification to React Native's compiled RCTAppearance.mm. The [event bridge](lifecycle/bridge.mjs) passes effective changes to React Native Appearance.js and useColorScheme. The [binding](appearance.mjs) caches the synchronous getter and adapts Uniwind. AppKit and hosted SwiftUI render the result. This covers neither OS trait delivery nor mobile visual parity.

[Settings in System mode](.local/matched/appearance-zodfl_nq/adaptive-dark.png) · [Composer light](.local/matched/appearance-zodfl_nq/adaptive-composer-light.png) · [Composer dark](.local/matched/appearance-zodfl_nq/adaptive-composer-dark.png) · [Back](.local/matched/appearance-zodfl_nq/adaptive-return.png) · [Native and JS callbacks](.local/matched/appearance-zodfl_nq/1.json)

| Agent request | [A](.local/matched/appearance-xihhayhx/raw.jsonl) ms | [B](.local/matched/appearance-eztcecet/raw.jsonl) ms | [C](.local/matched/appearance-zodfl_nq/raw.jsonl) ms | Median ms |
|---|---:|---:|---:|---:|
| Settings follows dark | 15.00 | 13.54 | 12.94 | 13.54 |
| Duplicate dark | 0.27 | 0.29 | 0.29 | 0.29 |
| Composer follows light | 4.15 | 4.41 | 4.40 | 4.40 |
| Composer follows dark | 3.87 | 3.20 | 3.76 | 3.76 |
| Dark with Light saved | 0.25 | 0.24 | 0.26 | 0.25 |
| Dark with Dark saved | 0.26 | 0.27 | 0.25 | 0.26 |
| Light with Dark saved | 0.15 | 0.13 | 0.14 | 0.14 |

Three passing scripted trials on M5 Pro, 48 GiB, macOS 27.2.1, five new host processes per trial, one isolated preference key per trial. Wall time from request write through parsed semantic reply excludes startup, model time and capture. Duplicate and masked requests measure acknowledgment with unchanged frame and tree. No physical display timing, p95 or stock comparison. Each trial checked persistence, callback order and restoration across launches.
