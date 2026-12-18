# Live driver trials · 17 December 2026

[Paired native stack, push and Back](../navigation/README.md)

[Fresh Argo pairing, CodeField focus and Composer](FOCUS.md) · [Stock Apple measurements](APPLE.md)

[Latest foreground and background measurements](../lifecycle/README.md)

[Stock measurements](STOCK.md) · [Current independent host timings and transition checks](INPUT.md)

[Stock control metadata and readiness timings](STOCK.md)

[Current lane status and matched acceptance checklist](ACCEPTANCE.md) supersedes the historical input-holder observation below.

Matched driver is a dedicated Codex test subagent. The same worker made decisions from semantic observations and sent commands in small batches through a persistent terminal. No separate Terra model was selected. This is the independent-host leg only. No cross-host ratio can be inferred.

## Task shared by all lanes

Argo Universal `1dd85ba48ed250626aad988ad9d94e4f1f8be156`. Start from a new test Device and empty fixture Server. Open Enter code instead and type the loopback address. Verify the typed value. Submit a new test code and approve only the matching Device. Require an authenticated Settings observation. Open Composer, check Auto-compact is present and Follow-up suggestions is on. Turn it off, verify callback and storage, then restart and verify the preference is still off. Use semantic observations first. No host permissions or personal account access.

Restart pair-local through Argo Runs per trial, then from tools/mobile-prototype run `node benchmarks/drive.mjs` after building per [PAIRED](../PAIRED.md). Observe responses as you issue the commands. The owner helper holds the code privately. The recorder requires existing capture access and scopes capture to the host window. For an unrecorded trial replace record-off with `tap switch.follow-up-suggestions switch.follow-up-suggestions false`. Close stdin after exit.

```
launch - button.enter-code-instead
tap button.enter-code-instead code
address
inspect
ticket
tap button.connect message Waiting_for_approval
approve
tap button.composer picker.auto-compact
rss
record-off
logs
restart
tap button.composer picker.auto-compact
logs
exit
```

## Results

M5 Pro 18 cores, 48 GiB, macOS 27.2.1 arm64. Node 24.22.2. The Server was already ready, prebuilt binaries and filesystem caches were reused. Each trial launched a fresh process. The renderer, routed Settings entry, local storage and platform limitations in [PAIRED](../PAIRED.md) all apply.

| Clean trial | Ready ms | Address ms | Open Composer ms | Off ms | Reconnect ms | Whole task s | Summed API s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [J2AWPn](../.local/matched/run-J2AWPn/trace.jsonl) | 739.693 | 48.264 | 49.514 | 7.188 | 387.600 | 11.319 | 1.648 |
| [IW6k1H](../.local/matched/run-IW6k1H/trace.jsonl) | 431.547 | 48.381 | 41.748 | 7.736 | 531.172 | 17.938 | 2.340 |
| [JqE5wZ](../.local/matched/run-JqE5wZ/trace.jsonl) | 549.818 | 40.815 | 55.679 | 9.363 | 492.649 | 14.405 | 2.393 |
| p50 | 549.818 | 48.264 | 49.514 | 7.736 | 492.649 | 14.405 | 2.340 |
| p95 | 739.693 | 48.381 | 55.679 | 9.363 | 531.172 | 17.938 | 2.393 |

All three passed without retries. All showed encrypted system.info before/after restart, native ToggleView.onIsOnChange 0, Fabric topIsOnChange tag 86, persisted follow-up-suggestions and false on the second mount. The [pilot](../.local/matched/run-ANA7It/trace.jsonl) also reached persisted off but passed null for the optional type condition twice. Both requests reported errors after mutation. The corrected driver omits the field. Pilot excluded.

Nearest-rank p95 of three is the maximum. Measurements run from command handling to semantic response receipt. Ready includes spawning the agent and host until Enter code instead is present. Total spans first launch command through last log response, including decision and terminal gaps, owner RPCs and evidence collection. API sum includes screenshot calls when taken. No per-call inference clock was available, so the difference cannot be attributed solely to the model. No screenshots were needed for decisions. The last two trials included recording during the toggle and RSS before it. Treat pooled statistics as descriptive only. The three toggle replies were 149 bytes each, Rust paint intervals 1219, 1369 and 1334 µs, excluding presentation. RSS sums from Python, Rust/SwiftUI and Node were 257760 and 246272 KiB, excluding Server and driver and possibly double-counting shared memory.

[Settings](../.local/matched/run-ANA7It/13.png) · [Before](../.local/matched/run-JqE5wZ/16.png) · [After](../.local/matched/run-JqE5wZ/17.png) · [Recorded change](../.local/matched/run-JqE5wZ/.local/paired.mp4) · [Second capture](../.local/matched/run-IW6k1H/movie.mp4). Each movie has ten sampled frames. Capture timing does not establish actual display cadence.

## Other lanes

- Apple Simulator lease returned Argo Pool 1, iPhone 18 Pro iOS 27.2. The isolated ios-prototype Run reported development Metro on 4122. Simulator status repeatedly showed another live Run expo with control person. The input gate in packages/engine/src/simulators/simulator-state.ts refuses Agent input under that condition. No takeover, Play or baseline timings.
- Arena Mobile `9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3`. No active Android lane for the exact checkout. Native Lane src/build.ts buildId using androidTarget for this checkout computed 463b7f80af96a334. The corresponding app-dev-debug.apk was absent under ~/.native-lane/builds. The checkout has a Gradle output, but Native Lane checks its own cache. A miss risks remote access with lane up or a new build with --local. Neither is authorized here. Argo has no checkout APK under apps/universal-app/android/app/build/outputs/apk.
- Separate independent Arena [upgrade gate](../.local/matched/arena.png), one live trial. Real index.js, App, RootComponent, forced-upgrade screen and AppUpdateButton. Launch service 168993 µs, inspect 37 µs, screenshot 27023 µs. CTA tap returned frame 2 in 2223 µs with an empty diff. Logs confirmed Linking.openURL intercepted for the store URL. No external navigation. This is a fixture gate, excluded from search and device comparisons.

### Arena native Yoga follow-up

Three fresh processes, zero retries. I inspected the semantic tree before each tap, recorded the window and verified the intercepted URL via logs. All showed App update required with Download from App Store at y 671. The Yoga output was x 33, y 671, width 327, height 56 on both commits in each trial. All reached frame 2 and logged Linking.openURL intercepted for https://apps.apple.com/app/id6499444724 with no semantic diff. No external navigation was attempted by the host. This fixture gate remains outside the search benchmark.

| Raw | Launch µs | Inspect µs | Capture µs | Tap µs | Tap paint µs |
| --- | ---: | ---: | ---: | ---: | ---: |
| [1](../.local/matched/arena-yoga-1.jsonl) | 378282 | 22 | 136858 | 2124 | 663 |
| [2](../.local/matched/arena-yoga-2.jsonl) | 189118 | 27 | 33216 | 1796 | 577 |
| [3](../.local/matched/arena-yoga-3.jsonl) | 228441 | 26 | 34306 | 1972 | 650 |

[Representative screenshot](../.local/matched/arena-yoga.png). These are JSONL service times, excluding model and external terminal dispatch. The tap time ends at the second commit. The log check is separate.

### Arena guest Home search

Arena Mobile `9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3` ran via ARENA_NORMAL=1 on the independent host. I observed HomeScreen, opened search, checked the focused empty SearchHistory field, typed **rookie**, checked the value and cross button, cleared the field, verified that the cross disappeared and dismissed back to Home. No submit, remote search, account access or transaction. One live success and five replay successes without retries.

[Home](../.local/matched/search-live-l2ouqfyl/home.png) · [Typed](../.local/matched/search-live-l2ouqfyl/typed.png) · [Cleared](../.local/matched/search-live-l2ouqfyl/clear.png) · [Returned](../.local/matched/search-live-l2ouqfyl/returned.png) · [Window recording](../.local/matched/search-live-l2ouqfyl/flow.mp4) · [Live trace](../.local/matched/search-live-l2ouqfyl/results.jsonl)

The live task took 15.153 s from spawning the agent process to receiving final logs. Summed API wall was 1.541 s. The residual includes model decisions, tool scheduling, terminal round trips and evidence handling, with no separate inference clock. RSS at Home was 275216 KiB summed over Python, Rust and Node. I used semantic observations for decisions. The four screenshots and 89 sampled frames over 9.28 s document visual changes. They were excluded from the replay timing runs.

| Step | Live wall ms | Replay wall ms p50 / p95 | Agent service µs p50 / p95 | Paint µs p50 / p95 | Reply bytes p50 / p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Start → Home | 1179.317 | 761.706 / 939.142 | 694266 / 856754 | 1403 / 1455 | 572 / 572 |
| Open → focused field | 137.453 | 134.563 / 135.008 | 134485 / 134932 | 5616 / 5644 | 272 / 272 |
| Type → value and cross | 24.113 | 16.227 / 16.554 | 16096 / 16491 | 2166 / 2332 | 189 / 189 |
| Clear → empty | 7.413 | 7.522 / 9.595 | 7375 / 9470 | 1237 / 1279 | 129 / 129 |
| Dismiss → Home | 3.220 | 3.188 / 3.312 | 3114 / 3223 | 1125 / 1197 | 570 / 570 |

Five fresh-process replays took 910.924 / 1104.075 ms p50 / p95 from spawn through return to Home. Summed RSS after the flow was 288352 / 291088 KiB. Each sample has the same limitations as the Argo driver above. Nearest rank p95 here is the maximum. The first opening includes lazy module loading. These are process-cold runs with the host already built. The warm inputs use the same process and each action waits for its semantic condition. Rust paint measures a host commit, excluding display latency.

Raw JSONL includes the original responses, timing boundaries, request/response byte counts and logs. RSS is beside each trace in rss.json. [Replay 1](../.local/matched/search-repeat-7jcb3ej7/results.jsonl) · [Other samples](../.local/matched/search-repeat-012n7jei/results.jsonl) · [Sample](../.local/matched/search-repeat-mar8fc6o/results.jsonl) · [Sample](../.local/matched/search-repeat-u4avgu28/results.jsonl) · [Sample](../.local/matched/search-repeat-wvv37kjr/results.jsonl)

[Driver](search.py) runs from tools/mobile-prototype using `python3 benchmarks/search.py 5` for replay. Omit 5 for stdin commands. The live commands were home, capture home, rss, logs record, open, inspect, type, capture typed, clear, capture clear, dismiss, capture returned, logs and exit, one per line. The recorder uses existing screen capture access on the owned window only.

The trace loads the real SearchHistory, useSearchHistoryHandler, SearchBox, SearchHistoryService, search icons and noopSearchClient. The [Home adapters](../arena/home.mjs) supply guest state, in-memory storage, a narrow Redux store and limited local rendering. The Home feed is empty. An untranslated nav.wallet label remains. No results, recommendations, populated history, mobile keyboard, full native navigation or visual parity are established. No matched device data was obtained.

## React Native text delegate checks

One fresh live trial per app on the binaries linking each app's RCTBackedTextInputDelegateAdapter.mm. Both passed on the first attempt. These correctness runs remain separate from the earlier latency samples. The [local field bridge](../input/field.m) adapts macOS editing to React Native delegate calls. Each trace shows a single replacement followed by a caret selection. This does not test per-key IME behavior, an iOS software keyboard or Android input.

- Argo [field events](../.local/matched/run-k6wPZI/rn-field.json) · [redacted trace](../.local/matched/run-k6wPZI/trace.jsonl) · [address before minting](../.local/matched/run-k6wPZI/3.png) · [Settings](../.local/matched/run-k6wPZI/13.png) · [on](../.local/matched/run-k6wPZI/16.png) · [off](../.local/matched/run-k6wPZI/17.png) · [reopened](../.local/matched/run-k6wPZI/5.png). Begin, shouldChange 0 0, change, selection 14 0 and end were observed for the address. The pairing digits use a separate path. A fresh isolated Server accepted the test Device. Encrypted system.info, ToggleView.onIsOnChange 0, Fabric topIsOnChange tag 86, preference write, encrypted reconnect and restored false were observed. The inactive macOS window muted the switch tint. The thumb moved and stayed on the left after relaunch.
- Arena [field events](../.local/matched/search-live-45yrnrhf/rn-field.json) · [trace](../.local/matched/search-live-45yrnrhf/results.jsonl) · [Home](../.local/matched/search-live-45yrnrhf/home.png) · [typed](../.local/matched/search-live-45yrnrhf/typed.png) · [cleared](../.local/matched/search-live-45yrnrhf/clear.png) · [returned](../.local/matched/search-live-45yrnrhf/returned.png). Begin, shouldChange 0 0, change, selection 6 0 and end were observed. The focused field showed rookie and the clear button. Clear emptied the field and removed the button. Dismiss restored Home without submitting a search.

## RCTUITextField regression

The next binaries linked the apps' Singleline/RCTUITextField.mm. Both independent live runs emitted `source input RCTUITextField RCTBackedTextFieldDelegateAdapter`. Each trace then showed begin, shouldChange 0 0, change, selection and end in order. Both passed on the first attempt. These checks exercise the React Native classes through the local UIKit compatibility layer. They do not establish OS keyboard fidelity.

- Argo [class and lifecycle](../.local/matched/run-VXFLyp/rn-field.json) · [redacted trace](../.local/matched/run-VXFLyp/trace.jsonl) · [address](../.local/matched/run-VXFLyp/3.png) · [Settings](../.local/matched/run-VXFLyp/13.png) · [on](../.local/matched/run-VXFLyp/16.png) · [off](../.local/matched/run-VXFLyp/17.png) · [reopened](../.local/matched/run-VXFLyp/5.png) · [recording](../.local/matched/run-VXFLyp/.local/paired.mp4). The address field selected 14 0. Approval led to encrypted system.info. The switch sent topIsOnChange on tag 86 and saved off. Relaunch reconnected with the preference still off. The window was inactive for the switch capture, with the thumb moving left and muted tint.
- Arena [class and lifecycle](../.local/matched/search-live-_1ekv81v/rn-field.json) · [trace](../.local/matched/search-live-_1ekv81v/results.jsonl) · [Home](../.local/matched/search-live-_1ekv81v/home.png) · [typed](../.local/matched/search-live-_1ekv81v/typed.png) · [cleared](../.local/matched/search-live-_1ekv81v/clear.png) · [returned](../.local/matched/search-live-_1ekv81v/returned.png) · [recording](../.local/matched/search-live-_1ekv81v/flow.mp4). SearchHistory received focus, rookie appeared with selection 6 0, the cross cleared the field, and dismiss returned to Home without submitting.

## Historical Arena gamma stack regression

The current driver runs the standard backend with `python3 benchmarks/search.py push` from tools/mobile-prototype. The following historical gamma results used the earlier binary and gamma lifecycle expectations. Send home, capture home, logs record, push, inspect, capture language, back, inspect, capture returned, logs and exit, one command per line. Pass a count after push for deterministic replay. Without push, the same driver retains the guest search workload.

The guest Home entry uses the real Arena app. [The test hook](../arena/route.mjs) calls Arena NavigationRef.push from Home. This is an API-initiated transition. No Home affordance for Language & Region was tested. The return uses a tap on the app's actual Back button. Locale hooks supply English US and UK test choices. The [bridge](../arena/stack/bridge.mjs) maps the active nested stack onto [installed gamma stack sources](../arena/stack/build.sh) with a local [controller runtime](../arena/stack/runtime.mm). This exercise does not compile the ordinary RNSScreen.mm path or establish UIKit parity. [Host drawing](../arena/paint.m) implements slide motion. stackFrame samples are draw calls with direction, elapsed seconds and eased progress. They cannot establish display cadence.

[First strict failure](../.local/matched/push-live-2vra_1wj/results.jsonl) · [Diagnostic trace](../.local/matched/push-live-3lyeeokd/results.jsonl) · [Lifecycle and frames](../.local/matched/push-live-3lyeeokd/stack.json) · [Pushed screen](../.local/matched/push-live-3lyeeokd/language.png) · [Recording](../.local/matched/push-live-3lyeeokd/flow.mp4)

The first strict trial stopped when five parent tab targets survived the push. A diagnostic run with only the covered child check completed the round trip. The screenshot showed an empty bottom bar while the tree still exposed actionable tab targets. Arena's src/utils/navigation/tabStackUtils.ts and src/rootNavigation/TabNavigation/index.tsx hide the bar for this route. Both attempts therefore fail the full visibility criterion. The diagnostic recorded 65 stackFrame samples, ordered native callbacks and a byte-identical Home screenshot after Back. Its launch included a rebuild. It is excluded from performance measurements. The strict guard now checks both covered Home controls and hidden parent tabs.

### Verified stack correction

After the visibility correction, one live trial and three fresh replays passed the strict checks without retries. The seven installed gamma translation units are listed in [stack/build.sh](../arena/stack/build.sh). [Home](../.local/matched/push-live-hh8nh72z/home.png) → [Language & Region](../.local/matched/push-live-hh8nh72z/language.png) → [Home again](../.local/matched/push-live-hh8nh72z/returned.png). [Recording](../.local/matched/push-live-hh8nh72z/flow.mp4) · [Event and draw trace](../.local/matched/push-live-hh8nh72z/stack.json) · [Live API trace](../.local/matched/push-live-hh8nh72z/results.jsonl)

The pushed tree and follow-up inspect contained only screen, button.backbutton and button.titlebutton. No actionable Home search or tab targets remained. Back returned to the same Home screen tag, with a byte-identical screenshot. The callback sequence matched the ordered native will-appear, appear, will-disappear and disappear notifications. The stack additionally reported dismissal and settlement. The recording sampled 59 frames over 5.92 seconds. The live host separately logged 41 draw samples in each direction. Neither directly measures display presentation.

| Raw replay | Push / Back draw samples | Push / Back through semantic response, ms |
| --- | --- | --- |
| [First](../.local/matched/push-repeat-l0e5guz0/results.jsonl) | 42 / 39 | 352.913 / 332.448 |
| [Second](../.local/matched/push-repeat-j1a4v2yn/results.jsonl) | 41 / 42 | 340.300 / 332.584 |
| [Third](../.local/matched/push-repeat-gfez5i5l/results.jsonl) | 42 / 41 | 345.613 / 332.393 |

Each directory includes stack.json with every reported native lifecycle event and draw sample. The host uses a 320 ms transition. The driver checks both directions for monotonic elapsed times and completion, the exact callback and stack order, route changes and repeated semantic visibility. No Apple or Android control was exercised.

## Standard Arena screen stack

The default Arena binary now uses the installed RNSScreenStack.mm and RNSScreen.mm through [the standard build](../arena/standard/compile.sh) and [local bindings](../arena/standard/Bindings.mm). One fresh live trial and three fresh deterministic replays passed without retries. Launch, API push and Back use the guest workload on revision 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3. Run `python3 benchmarks/search.py push 3` from tools/mobile-prototype to replay. For a live run omit 3, then send home, capture home, logs record, push, inspect, capture language, back, inspect, capture returned, logs and exit as separate lines.

[Home](../.local/matched/standard-live-o5xfiqdv/home.png) → [Language & Region](../.local/matched/standard-live-o5xfiqdv/language.png) → [Returned Home](../.local/matched/standard-live-o5xfiqdv/returned.png) · [Live recording](../.local/matched/standard-live-o5xfiqdv/flow.mp4) · [Live API responses](../.local/matched/standard-live-o5xfiqdv/results.jsonl) · [Lifecycle and draw log](../.local/matched/standard-live-o5xfiqdv/stack.json)

NavigationRef.push initiated the transition through an API. I checked the pushed screen and tapped Arena's actual Back button. Only the title and Back targets were exposed. Both Home search and parent tabs were absent. The initial and returned Home images were byte-identical. Locale choices are fixtures. I did not change the locale.

The trace required RNSScreenStackView, RNSScreenView and RNSScreen at depths 1 → 2 → 1. All three operations emitted RNSScreenStack finish. The native pop emitted Dismiss then Disappear for the outgoing screen, then Appear for Home. The JS callback checks cover WillAppear, Appear, WillDisappear and Disappear. Pop progress ran from zero to one on returning Home only. The removed snapshot emitted no progress. The checks reject the older gamma event order. No gesture-driven pop, cancellation, continuous native transition progress or Apple UIKit equivalence is demonstrated.

| Evidence | Push / Back through semantic response, ms | AppKit draws, push / pop | AppKit elapsed at last draw, push / pop, ms |
| --- | --- | --- | --- |
| Live, recording enabled | 353.940 / 332.545 | 42 / 41 | 326.712 / 325.083 |
| [Replay 1](../.local/matched/standard-repeat-qw3yf8n5/results.jsonl) | 345.444 / 339.398 | 42 / 41 | 325.164 / 322.250 |
| [Replay 2](../.local/matched/standard-repeat-frp9qe6u/results.jsonl) | 343.934 / 332.033 | 41 / 42 | 321.790 / 326.481 |
| [Replay 3](../.local/matched/standard-repeat-aj4f5f6i/results.jsonl) | 345.039 / 332.769 | 41 / 42 | 323.988 / 324.944 |

Each replay directory has a separate stack.json. The 320 ms AppKit slide is implemented in [paint.m](../arena/paint.m). The live movie has 64 capture samples over 6.04 seconds. Native progress endpoints, AppKit draw invocations and sampled movie frames measure different events. None establishes device presentation rate. No device control was used.
