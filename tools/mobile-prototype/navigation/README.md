# Paired Argo Settings push and Back

17 December 2026 UTC. Apple M5 Pro, 18 cores, 48 GiB, arm64 macOS 27.2.1. Argo application sources 1dd85ba48ed250626aad988ad9d94e4f1f8be156 via [pin.sh](../pin.sh) in checkout aa7a1e6e4763783da22b2242be27a4acd2e4cca9. The [isolated Server](../PAIRED.md) and retained test phone were already paired. From tools/mobile-prototype run the following for one captured cycle and a separate process with three timed cycles.

```sh
bash pin.sh python3 navigation/check.py
```

[Settings](../.local/matched/settings-stack-ja44gr2x/settings.png) · [Push at 46.9%](../.local/matched/settings-stack-ja44gr2x/push.png) · [Composer](../.local/matched/settings-stack-ja44gr2x/composer.png) · [Back at 47.1%](../.local/matched/settings-stack-ja44gr2x/back.png) · [Restored Settings](../.local/matched/settings-stack-ja44gr2x/returned.png)

[Capture events](../.local/matched/settings-stack-ja44gr2x/capture.json) · [Repeat events](../.local/matched/settings-stack-ja44gr2x/repeat.json) · [Raw responses and clocks](../.local/matched/settings-stack-ja44gr2x/samples.jsonl) · [Native source hashes](../.local/navigation/sha256)

## Execution boundary

- Actual entry and encrypted system.info RPC. The paired shell selects Settings. Argo's settings layout, SectionStack, SectionRoot, settings index and composer route run. The Expo Button callback reaches Fabric topButtonPress and the app navigation hook. Expo Router's installed CommonActions and StackRouter own NAVIGATE and GO_BACK. The host supplies the two-route table, initial stack, URL mapping and React mounting adapter. Back is the agent's `{"op":"back","until":{"id":"button.composer","enabled":true}}` action. There is no native navigation bar tap or edge gesture.
- [Build](build.sh) compiles unchanged react-native-screens 4.30.1 RNSScreenStack.mm, RNSScreen.mm and two event implementations with Argo's RN 0.88.1 headers, local dependency headers from the Arena Pods tree and the private framework headers. [Runtime](../arena/stack/runtime.mm) supplies the single-window controller hierarchy. [Bindings](../arena/standard/Bindings.mm) provide mount transactions, ancestor-coordinate conversion and flexible width/height snapshot sizing. The first linked run failed on willMoveToWindow:, which this version no longer overrides. The host checks selector availability and delivers didMoveToWindow under an attached React root. The second failed on isDescendantOfView:. The implementation now walks physical parents and accumulates origins for conversion to an ancestor.
- The unchanged stack module orders controller changes. Host JS adapters receive the lifecycle notifications. [Check](check.py) asserts the native sequence and corresponding JS appearance callbacks, authenticated RPC, Expo Button events, actual router actions, same root, distinct dismissed children, intermediate progress, settled trees and identical endpoint PNGs. Root 132 survived three pushes. Detail tags 146, 206 and 242 each dismissed once.
- [Surface](Surface.m) uses AppKit, a frozen outgoing snapshot, a live incoming view, a host-defined 320 ms slide and the transition coordinator's Core Animation progress. A rejected first capture showed Auto-compact crossing the page boundary. Moving the live surface as a sibling of the outgoing snapshot fixed this. The viewport stays portrait at 393 × 760 points. These are display-link samples, not verified presented GPU frames. No claim of iOS parity, UIKit header appearance, Liquid Glass, keyboard, arbitrary affine conversion, rotation, modals, interactive cancellation or Android support. Drawer, haptics, attention badge, banner, layout wrapper, general Expo linking, full Fabric and true freeze behavior remain incomplete. The visible tree selects the top child. The underlying React route remains mounted.

## Local measurements

One prebuilt process, three cycles, persistent pipe, full replies. OS caches uncontrolled. Wall times start before sending the action. Ack is the adapter receiving the Rust dispatch marker. Back acknowledges forwarding the command. State includes receiving and decoding a matching tree after the transition. Model, build, screenshot and shell tool time excluded. Too few independent samples for tail claims. Timings from the previous direct route adapter are historical.

| Operation | Raw wall ms | Median ack ms | Median state ms | Median reply bytes |
| --- | --- | ---: | ---: | ---: |
| Start to paired Settings | 476.624 | — | 476.624 | 713 |
| Inspect | 0.099, 0.105, 0.045 | — | 0.099 | 709 |
| Tap Composer | 456.905, 432.936, 433.099 | 0.702 | 433.099 | 789 |
| Back command | 358.467, 357.981, 359.016 | 0.069 | 358.467 | 745 |

Timed cycles logged 41 push and 40 pop samples apiece. A separate `PROBE_SURFACE=1 bash pin.sh node proof-pair.mjs --retained` during repository verification checked the control change, restored off and verified persistence after relaunch. [Before](../.local/matched/disclosure-WoaN3y/paired-before.png) · [After](../.local/matched/disclosure-WoaN3y/paired-after.png) · [12 snapshots over 1.4 seconds](../.local/matched/disclosure-WoaN3y/paired.mp4) · [Timings](../.local/matched/disclosure-WoaN3y/paired-times.json). Surface mode requests disabled SwiftUI toggle animations. The recording samples settled states, excluding transition intervals.

Arena 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3 passed [guest menu navigation](../.local/matched/guest-menu-hbp6ose2/trace.json) and Search after rebuilding the common host changes. See [guest setup](../benchmarks/MENU.md).

## Stock controls

The matched driver verified the [Apple samples](../benchmarks/APPLE.md) against raw records. Stopped spare through bootstatus and lease return 6153 ms once, prior boot history unknown. Apple Settings foreground after Home 938.081 ms median ack and 6281.778 ms through guarded PNG, n=2. Neither a readiness query nor the development Metro reconnect measures cold app launch. No matched speed ratio.

Apple pairing remains gated on explicit authorization for a single Return key action on the disposable Address field, which could submit an empty form. No ticket entered. Arena on Apple needs a separate isolated lease and an approved preinstalled compatible dev client with the matching guest flag. Android still reports six uncertain lanes and none assigned to Arena. It needs an authorized isolated serial and the matching local Native Lane artifact 463b7f80af96a334. No build or retrieval. First-ever boot, repeat shutdown boot, Android snapshot resume and matched stock app timings remain unmeasured.

## Private Reduce Motion and paired Settings

Run `bash pin.sh python3 navigation/check.py` from tools/mobile-prototype with pair-local ready. Use `{"op":"reduceMotion","enabled":true,"at":2}` against paired Argo, substituting the last inspected frame. The two-app driver also needs `"app":"argo"`. The setting defaults off in each new process. This path is limited to active paired Argo. No Mac setting is read or changed.

[Motion.mm](../lifecycle/Motion.mm) includes the unchanged installed RCTAccessibilityManager.mm. [Build](../lifecycle/motion.sh) · [Hashes](../.local/lifecycle/motion.sha256). Private UIAccessibility functions supply Boolean state. Foundation delivers the notification. React Native registers its observer, queries the state, suppresses unchanged values, emits the event and runs its native getter. A small registry handles EventDispatcher only. Rust checks native getter and event agreement. The [JS adapter](../lifecycle/bridge.mjs) caches the checked value for NativeAccessibilityManager and delivers the event through RCTDeviceEventEmitter. A probe listener and the installed AccessibilityInfo.js promise must agree before the agent receives a reply. No claim that the Settings screen subscribes to that event.

The [compositor](Surface.m) ties the preference for cross-fade to Reduce Motion in this experiment. This is a host policy. The two preferences are not independently implemented. With the setting on, the outgoing snapshot fades above a stationary live page using the existing transition clock. With it off the normal slide remains. The app still requests animated push and pop. Other accessibility flags initialize false with Large content size. Generated spec selectors, focus posting, announcements through this native module, TurboModule construction and bridge lookup are unsupported. The earlier scanner announcement path remains separate.

| Captured mid-transition | Slide | Fade |
|---|---|---|
| Settings to Composer | [Push](../.local/matched/settings-stack-5tbpe7zi/push.png) | [Push](../.local/matched/settings-stack-5tbpe7zi/fade-push.png) |
| Composer to Settings | [Back](../.local/matched/settings-stack-5tbpe7zi/back.png) | [Back](../.local/matched/settings-stack-5tbpe7zi/fade-back.png) |

[Default trace](../.local/matched/settings-stack-5tbpe7zi/repeat.json) · [Accessibility and fade trace](../.local/matched/settings-stack-5tbpe7zi/fade-repeat.json) · [Raw timing and semantic replies](../.local/matched/settings-stack-5tbpe7zi/samples.jsonl) · [First passing trial](../.local/matched/settings-stack-ibsogov9/samples.jsonl).

Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156, M5 Pro, 48 GiB, macOS 27.2.1. Same local Server and prebuilt Mac host. Separate capture process and timing process for each mode. The final timed runs each used three warm round trips with no screenshot or model calls. Ack measures script write to the first acceptance marker at the adapter. End measures through parsed settled semantic state. The agent received the motion change in 2.221 ms, duplicate in 0.163 ms and restoration in 1.012 ms. Only two native and two JS callbacks occurred.

| Request | Median ack ms | End samples ms | Median end ms |
|---|---:|---|---:|
| Slide push | 0.547 | 454.670, 453.342, 458.574 | 454.670 |
| Slide Back | 0.211 | 412.123, 398.037, 409.505 | 409.505 |
| Fade push | 0.134 | 451.868, 455.918, 446.322 | 451.868 |
| Fade Back | 0.283 | 418.966, 396.140, 414.375 | 414.375 |

Each timed transition recorded 20 draw samples. Every fade sample kept both x origins at zero and opacity decreased to zero. Both paths passed the same native and JS lifecycle sequence, dismissal and settled checks. Final Settings and Composer captures were byte-identical across modes. Draw samples do not measure physical presentation. No p95, stock comparison or UIKit visual parity claim.

## Incoming URL while Settings is active

Run `bash pin.sh python3 navigation/check.py` in tools/mobile-prototype with pair-local ready. On the paired host, inspect Settings and replace 2 below with the returned frame. The two-app driver additionally needs `"app":"argo"`.

```jsonl
{"op":"incomingURL","url":"argo:///settings/composer","at":2,"full":true}
{"op":"back","until":{"id":"button.composer","enabled":true},"full":true}
```

[Native entry](../lifecycle/Link.mm) compiles the installed RCTLinkingManager.mm unchanged. [Hashes](../.local/lifecycle/link.sha256). Only the fixed development URL crosses the agent boundary. The host directly invokes its application delegate class method with the private application object. React Native posts a Foundation notification, observes it and emits the URL. The subclass captures the emitter payload. Rust checks for delivery before acknowledging. The private pipe forwards it to [React Native Linking.js](../lifecycle/bridge.mjs) through RCTDeviceEventEmitter and NativeEventEmitter. The [navigation binding](routes.mjs) subscribes, extracts the pathname, calls Argo's actual +native-intent.ts redirectSystemPath with initial=false and dispatches the result via the existing Settings router adapter. StackRouter and the previously described native screen lifecycle handle the push. No Expo button callback is permitted during URL navigation.

This covers one injected warm URL with an active paired Settings root. No macOS URL is opened. No external data, invite or ticket is accepted. The host assumes the non-scene delegate branch. The delegate caller, emitter transport, listener registration and route mapping are adapters. No OS registration or dispatch, Expo Router URL parser, background activation, initial launch URL, saved-session restoration, universal links, outbound link handling, Android intents or stock platform comparison is established.

[Before](../.local/matched/settings-stack-tmks1090/url-settings.png) · [Push](../.local/matched/settings-stack-tmks1090/url-push.png) · [Composer](../.local/matched/settings-stack-tmks1090/url-composer.png) · [Button reference](../.local/matched/settings-stack-tmks1090/composer.png) · [Back](../.local/matched/settings-stack-tmks1090/url-back.png) · [Returned](../.local/matched/settings-stack-tmks1090/url-returned.png) · [Trace](../.local/matched/settings-stack-tmks1090/url-repeat.json) · [Rejected requests](../.local/matched/settings-stack-tmks1090/url-capture-rejections.json) · [Samples](../.local/matched/settings-stack-tmks1090/samples.jsonl).

The query-bearing URL, stale frame and duplicate request from Composer failed before delivery. Exactly one native event, JS event and redirect occurred per accepted request. The same ordered lifecycle checks passed for button, fade and URL navigation. All three settled view captures matched the corresponding button states byte for byte. Composer SHA-256 was a53bddddb4854d5b2434f7e6b54c744aa6d59c87ef632e9fe019c0e92edb5a15. These are AppKit view captures.

Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156, M5 Pro, 48 GiB, macOS 27.2.1. One capture run and a separate prebuilt process with three warm round trips per mode. Script write through first acceptance marker observed in the adapter and through parsed settled semantic reply, excluding prior inspect, model dispatch and screenshots. URL replies were 788–790 bytes. No p95 or speedup inference.

| Request | Median ack ms | End samples ms | Median end ms |
|---|---:|---|---:|
| Incoming URL | 0.214 | 458.502, 437.138, 439.179 | 439.179 |
| Back after URL | 0.080 | 370.492, 365.010, 410.397 | 370.492 |
| Button | 0.218 | 454.815, 460.236, 457.143 | 457.143 |
| Back after button | 0.248 | 414.765, 409.332, 412.546 | 412.546 |

## Launching and resuming through one URL request

This earlier trial extended active-only injection. The current implementation uses [direct initial mounting](#direct-initial-mounting). Run `bash pin.sh python3 benchmarks/links.py` with the private pair-local Run ready. Send the same request to the persistent two-app driver for a stopped, retained or active Argo process.

```jsonl
{"op":"openURL","app":"argo","url":"argo:///settings/composer","full":true}
```

Only this address is accepted. No external open is attempted. An optional at value must refer to a running Argo frame. [Device dispatch](../device.py) rejects unsupported URLs and stale frames before switching windows. In a new process the [native adapter](../lifecycle/Link.mm) supplies UIApplicationLaunchOptionsURLKey on a private bridge. The unchanged RCTLinkingManager.getInitialURL resolves the URL or null. Rust seeds the child with the checked result. [Linking.js](../lifecycle/bridge.mjs) obtains it through a cached NativeLinkingManager getter. The first Settings appearance consumes it once. [Routing](routes.mjs) uses Argo +native-intent.ts with initial=true and adapts createURL('/') to the development scheme. Settings mounts before the animated push because the host supports one controller change per commit. Back therefore exposes Settings. This does not verify the stock launch stack or the absence of a visible intermediate screen.

Retained delivery waits for active AppState and the isolated connection to resume before the native URL notification. Active delivery skips the switch. All three paths return the settled Composer tree. This is process-local routing. There is no Launch Services registration, external OS request, iOS SceneDelegate, general Expo Router parser, Android intent, saved Session route or pairing link.

[Raw requests and replies](../.local/matched/launch-links-nap4iv42/raw.jsonl) · [Native and JS event order](../.local/matched/launch-links-nap4iv42/trace-0.json) · [Ordinary launch with null URL](../.local/matched/settings-stack-05zhpj4w/repeat.json) · [Initial](../.local/matched/launch-links-nap4iv42/initial.png) · [Resume](../.local/matched/launch-links-nap4iv42/resume.png) · [Active](../.local/matched/launch-links-nap4iv42/active.png) · [Back](../.local/matched/launch-links-nap4iv42/back.png) · [Arena before](../.local/matched/launch-links-nap4iv42/language.png) · [Arena after](../.local/matched/launch-links-nap4iv42/language-2.png).

M5 Pro, 48 GiB, macOS 27.2.1. Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156 and offline guest Arena 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3. Three cycles, fixed order, fresh Argo process each cycle, retained Arena on Language & Region. Each 76-byte request was timed from script write through parsed full semantic reply. Excludes Arena setup and rebuild, screenshot, model time and OS boot. First and second rows include hiding Arena. Three observations per case, no p95.

| Starting state | Samples ms | Median ms | Reply bytes |
|---|---|---:|---:|
| Argo stopped, prebuilt | 828.555, 835.334, 850.238 | 835.334 | 821–822 |
| Settings retained behind Arena | 456.611, 461.725, 463.607 | 461.725 | 839 |
| Settings active | 459.912, 444.108, 452.488 | 452.488 | 838–839 |

All nine navigations and returns passed. Per cycle there was one initial read, two URL events, three redirects and no button callback. The first cycle's three Composer captures matched the preceding button capture byte for byte. Arena's tree and AppKit image stayed identical on all three returns. No stock simulator timing or pixel equivalence is inferred.

## Direct initial mounting

Run `bash pin.sh python3 benchmarks/links.py` from tools/mobile-prototype with pair-local ready. The same openURL request now resolves the initial route before the first stack commit. [Routing](routes.mjs) initializes state with Expo Router's StackRouter action. The [native mounting code](../arena/standard/Bindings.mm) inserts both RNSScreenViews before calling the installed RNSScreenStack updateContainer. Its first-time path calls setViewControllers with animated=false. The [controller implementation](../arena/stack/runtime.mm) attaches the covered root and top, shows only the top, and checks controller order after reconciliation. This supports exactly one initial pair using the observed Settings screen props. Later updates still push or pop one controller. Multi-stack replacement and arbitrary route props remain unsupported.

In all three prebuilt launches, only Composer received native WillAppear, Appear and Settled and JS WillAppear and Appear before Back. There were no push animation frames during initial mounting. Back dismissed that controller and revealed the existing root. All nine URL operations and returns passed. The first cycle's [Composer](../.local/matched/launch-links-4uy6_de_/initial.png) and [Settings after Back](../.local/matched/launch-links-4uy6_de_/back.png) images were byte-identical to the corresponding earlier captures. Arena retained Language & Region. These are Mac host views. The trace establishes the first presented native stack controller, without measuring physical display timing or proving stock launch behavior.

[Earlier trace](../.local/matched/launch-links-nap4iv42/trace-0.json) · [Direct mount trace](../.local/matched/launch-links-4uy6_de_/trace-0.json) · [Raw prebuilt trial](../.local/matched/launch-links-4uy6_de_/raw.jsonl) · [Rebuild trial](../.local/matched/launch-links-_2dxlzxh/raw.jsonl) · [Tap, fade and active URL regressions](../.local/matched/settings-stack-ig_spsq_/samples.jsonl).

Same pinned apps, M5 Pro, 48 GiB, macOS 27.2.1, private running Server and retained offline guest Arena as above. Script write to parsed Composer tree, three cycles in fixed order. Excludes prior Arena setup, model time and screenshots. The separate rebuild trial included compilation in its first 7242.400 ms request. No device boot or p95.

| Argo start | Prebuilt samples ms | Median ms |
|---|---|---:|
| Stopped process, initial URL | 411.311, 402.134, 398.163 | 402.134 |
| Retained behind Arena | 461.451, 467.903, 469.429 | 467.903 |
| Active Settings | 458.723, 459.161, 458.176 | 458.723 |

The earlier stopped-process median was 835.334 ms with an intervening animated push. The destination checks are the same, while the lifecycle and animation workloads differ. Retained and active navigation still perform an animated push. These are separate sequential measurements, without a platform speed ratio.

## Composer Back control

Run `bash pin.sh python3 benchmarks/paired-access.py` and `bash pin.sh python3 benchmarks/appearance.py` with the isolated pair-local Run ready. Argo revision 1dd85ba48ed250626aad988ad9d94e4f1f8be156.

The narrow [SectionStack](../../../apps/universal-app/src/navigation/section-stack.tsx) supplies minimal display mode. The host previously dropped that option and emitted a semantic Back row without a control. [Build](build.sh) now takes one unchanged Objective-C method from the installed RNSScreenStackHeaderConfig.mm, shouldBackButtonBeVisibleInNavigationBar:, and compiles it into [the header adapter](Header.inc). [Input and method hashes](../.local/navigation/back.sha256). Its backItem represents the previous mounted controller's view tag. The supported header has no custom leading item or hide override. This tests one method of the mobile header source. The complete React Native Screens header class and UIKit navigation bar remain unsupported.

The AppKit NSButton uses the system chevron.backward symbol, an explicit accessibility role, a 44 point square target, and a black or white tint from the rendered scheme. The CSS tint hook still lacks the production token. Both the local pointer event and accessibility press reach the same target. Rust consumes the target event and dispatches through the existing JS router bridge. The normal back command now uses pointer input. Android hardwareBack retains the Kotlin and RN listener path. No stock appearance, Glass treatment, VoiceOver, swipe gesture, back menu or native interactive pop is established.

[Missing control](../.local/matched/launch-links-kdl1ao2s/initial.png) · [Initial contrast failure](../.local/matched/argo-access-8no3ddu3/before.png) · [Light](../.local/matched/appearance-ukxu42_n/adaptive-composer-light.png) · [Dark](../.local/matched/appearance-ukxu42_n/adaptive-composer-dark.png). The 2x capture test found 250 light-theme and 252 dark-theme pixels differing by over 100 grayscale levels from the background within the button bounds. Both images were also inspected visually.

[Accessibility tree](../.local/matched/argo-access-d43v2j8t/before.json) · [Callback trace](../.local/matched/argo-access-d43v2j8t/events.json) · [Scripted samples](../.local/matched/argo-access-d43v2j8t/raw.jsonl). On the M5 Pro host, one accessibility action took 0.330 ms to acknowledge and 368.368 ms to return parsed Settings with Composer enabled. One pointer tap after reopening took 0.349 ms and 405.708 ms respectively. These are single observations with no model time. The script also changed and restored the private toggle and verified its value after reopening.

[Android module regression](../.local/matched/launch-links-1gxf1ord/raw.jsonl) passed nine arrivals and returns with retained Arena, including a direct initial stack with a visible [Back control](../.local/matched/launch-links-1gxf1ord/initial.png).
