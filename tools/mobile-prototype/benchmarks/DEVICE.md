# Two retained apps on one local driver

Run from tools/mobile-prototype with the [isolated paired test Server](../PAIRED.md) ready and the [guest Arena workspace](../arena/README.md) available.

```sh
bash pin.sh python3 benchmarks/device.py
```

For interactive JSON Lines use `bash pin.sh python3 device.py`. Only the two pinned workloads are supported. Each has its own adapter, Rust host, JS process, native window, frame counter and event stream. Send one request per line. Keep frame references scoped to the app and its current process lifetime. Copy each screenshot before requesting another from the same app.

```jsonl
{"op":"open","app":"argo"}
{"op":"tap","app":"argo","target":"button.composer","until":{"id":"switch.follow-up-suggestions","enabled":true}}
{"op":"open","app":"arena"}
{"op":"list"}
{"op":"memoryWarning","app":"argo"}
{"op":"open","app":"argo"}
{"op":"screenshot","app":"argo"}
{"op":"back","app":"argo","until":{"id":"button.composer","enabled":true}}
{"op":"home"}
{"op":"close","app":"arena"}
{"op":"close","app":"argo"}
```

Open hides the previous window using the [native lifecycle path](../lifecycle/README.md). Home hides the active window. Background apps reject input. Closing one app leaves the other process intact. EOF closes both owned children. A failed new launch leaves the previous app hidden and available to reopen.

The driver injects UIApplicationDidReceiveMemoryWarningNotification via Foundation. Each app's installed RCTAppState.mm handles it. The Rust pipe routes the event to that app's JS emitter. A prototype subscriber through installed AppState.js checks exact sequence and unchanged visibility. This measures synthetic notification delivery only. There is no real OS memory pressure, reclamation, suspension, process eviction, or evidence that application code frees resources.

## Measurements

Apple M5 Pro, 48 GiB, macOS 27.2.1. Paired Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156 and guest Arena 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3. The scripted client measures from sending open to parsing a full semantic tree across both apps' lifecycle changes. It includes IPC and fresh Argo connection checks on return. Screenshot, memory warning and model time are outside that interval. Each series alternates five times per app. The later Home → Argo sample is separate.

| Run | To Argo median ms | To Arena median ms |
| --- | ---: | ---: |
| [Diagnostic run](../.local/matched/device-5fkbv5jd/raw.jsonl) | 39.561 | 43.249 |
| [With phase clocks](../.local/matched/device-0jpj0696/raw.jsonl) | 7.381 | 7.712 |
| [Rebuilt during repository verification](../.local/matched/device-me7palmb/raw.jsonl) | 46.818 | 47.583 |

The final run included compilation in first open (6.731 s Argo, 29.449 s Arena). Those are build-inclusive totals. The diagnostic run reached 431.857 ms. Small samples and variable scheduling make tail estimates unreliable. In the second run full replies were 847–849 bytes for Argo and 320–321 for Arena. The five warning callbacks per app took medians of 0.356 and 0.346 ms respectively. These are host measurements with AppKit surfaces. No mobile equivalence or stock speed ratio follows.

[Composer before](../.local/matched/device-0jpj0696/composer.png) · [after](../.local/matched/device-0jpj0696/composer-return.png) · [Language before](../.local/matched/device-0jpj0696/language.png) · [after](../.local/matched/device-0jpj0696/language-return.png). PNGs matched byte for byte within each pair. [Argo events](../.local/matched/device-0jpj0696/argo.json) · [Arena events](../.local/matched/device-0jpj0696/arena.json) · [Arena substitutions](../.local/matched/device-0jpj0696/arena-adapters.json) · [unsupported calls and omitted assets](../.local/matched/device-0jpj0696/arena-diagnostics.json). RNCMaskedView and RNSModule remain unsupported. No arbitrary app installation or mobile OS shell.

## Window ordering follow-up

In the 420.370 ms switch into Argo, Arena's background operation took 413.697 ms. The switcher now opts out of desktop window animations only. The native stack still animates. The [rebuild run](../.local/matched/device-rw274oqr/raw.jsonl) and [prebuilt run](../.local/matched/device-qy0ljaxr/raw.jsonl) both passed. [Argo](../.local/matched/device-qy0ljaxr/argo.json) and [Arena](../.local/matched/device-qy0ljaxr/arena.json) include microseconds spent ordering each window. Ten warm switches into each app across these two runs gave the following results. Ack is the client's interval to the destination adapter receiving Rust's acceptance marker, including hiding the previous app. The client receives this timestamp with the full reply. Nearest-rank p95 equals the maximum at this count. Scheduling varied and these two runs cannot establish a causal speedup.

| Destination | Median ack ms | Median full reply ms | p95 full reply ms | Median reply bytes |
| --- | ---: | ---: | ---: | ---: |
| Composer | 6.348 | 14.039 | 18.453 | 848.5 |
| Language & Region | 8.475 | 12.066 | 15.921 | 320 |

Prebuilt process opening took 1222 ms for Argo and 1741 ms for Arena once each. The latter includes hiding Argo. The [Composer](../.local/matched/device-qy0ljaxr/composer-return.png) and [Language & Region](../.local/matched/device-qy0ljaxr/language-return.png) captures matched their respective starting images. These checks only compare each host surface to itself.

## Switching while scanning

From tools/mobile-prototype, with the same isolated local Server ready and no personal phone state, run

```sh
bash permissions/build.sh && PROBE_CAMERA_SWITCH=1 bash pin.sh python3 permissions/check.py
```

The switcher enables decision and fixture only for foreground Argo in unpaired scanner mode. Arena inherits neither the test camera nor the phone flags. An [initial rejection](../.local/matched/permissions-np_mt28c/raw.jsonl) exposed a lifecycle allowlist limited to Settings and Arena. The [second run](../.local/matched/permissions-d3y0ujfh/raw.jsonl) reached background but waited eight seconds for a connection that an unpaired phone does not have. The bridge now waits for a foreground signal only while a connected session is mounted. The normal paired path still checks encrypted system.info on resume.

[Argo before](../.local/matched/permissions-qtuahf3a/rotated.png) → [Arena Home](../.local/matched/permissions-qtuahf3a/arena.png) → [Argo after](../.local/matched/permissions-qtuahf3a/resumed.png). Both Argo PNGs had SHA-256 8fea8dcce9f5a54bcf62ff5c3a57e877794cdd04442655e9ab14b8f5c0ab3498 and identical semantic state. [Native and JS callbacks](../.local/matched/permissions-qtuahf3a/events.json) both showed inactive → background → active. The driver rejected scanning in Arena and rejected both scanning and revocation for hidden Argo. No OS camera ownership or physical stream suspension is established.

[Switcher samples](../.local/matched/permissions-qtuahf3a/raw.jsonl) include a first Argo open of 5676.789 ms including host build checks, first Arena open of 1019.688 ms and one return of 3.379 ms. After return, 20 alternating QR frames through the switcher took 6.487 ms median and 7.125 ms nearest-rank p95 to parsed state. Median acknowledgement was 0.827 ms and median response was 463 bytes. See [decoder scope](../permissions/README.md). No separate inference calls.

[Paired regression](../.local/matched/device-dxg6plxl/raw.jsonl) passed Composer and Language & Region navigation, memory warnings and five switches each way. First opens were 522.328 and 865.409 ms respectively. Switching to retained Argo took 5.561 ms median and Arena 27.154 ms median. The workloads differ from the unpaired test. These are hosted application checkpoints on the same M5 Pro Mac, with no OS boot timing or stock comparison.

## Two active editors in retained apps

From tools/mobile-prototype with the isolated local Server ready, run the [script](two-editors.py) once or repeat on one pinned source extraction.

```sh
bash pin.sh python3 benchmarks/two-editors.py
bash pin.sh bash -ec 'for iteration in 1 2 3 4 5; do python3 benchmarks/two-editors.py; done'
```

This case uses a fresh unpaired phone on Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156 and guest Arena Mobile 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3. It leaves two digits and the test loopback address in Enter code. It opens Search from Arena Home, inserts Rookie 🏀 and replaces two UTF-16 units with é. Neither app submits a ticket, search or transaction.

The switcher isolates PROBE_EXPO_ADDRESS from Arena and enables PROBE_SEARCH_INPUT only in its guest child. Each process loads its own installed RN TextInputState, Keyboard and dismissKeyboard. [Arena's binding](../input/ownership.mjs) registers the editable SearchBox Fabric instance, forwards its ref and routes focus and blur through the installed renderer to the app. The Rust host handles the iOS single-line command endpoint. [The Mac field](../arena/paint.m) saves the editor range on blur and reuses the RN field and delegate when focus returns. The host rejects edits on blurred fields. The original guest path remains available outside this case.

[Initial Address](../.local/matched/editors-y6o34m6_/address.png) and [initial return](../.local/matched/editors-y6o34m6_/address-return.png) showed unexpected selection of the entire address despite matching text. The [Swift host](../swift/Address.swift) now snapshots the focused editor's UTF-16 range, checks the text and range on return, calls Expo setSelection in Swift character offsets and synchronizes the AppKit selection. This is host policy pending an iOS reference. The tests read back the field editor's selection and expect [14, 0] on Address and [2, 0] on Search. Arena also checks the RN range. Selection survives each switch and explicit dismiss and restore. Focus ownership is local to each process. Access for background requests is enforced by the driver.

[Address before](../.local/matched/editors-k1gpax93/address.png) · [Address returned](../.local/matched/editors-k1gpax93/address-return.png) · [Search before](../.local/matched/editors-k1gpax93/search.png) · [Search returned](../.local/matched/editors-k1gpax93/search-return.png) · [Argo events](../.local/matched/editors-k1gpax93/argo.json) · [Arena events](../.local/matched/editors-k1gpax93/arena.json). Each PNG pair matched byte for byte in all five processes. Native RCTAppState and AppState.js sequences agreed in each app. All 300 hidden requests were rejected, including 25 targeted edits of hidden Arena Search. Closing Search removed it from RN's registry.

[Raw samples](../.local/matched/editor-series.json) on M5 Pro, 48 GiB, macOS 27.2.1. Five fresh process pairs, five round trips each on prebuilt Mac hosts. Each row contains 25 observations, correlated within a process. p95 is ranked 24th. Driver wall time covers the persistent JSONL write through parsed semantic response. Switches include the lifecycle of both apps and exclude first launches and the final return after Search closes. Dismiss and restore include framework focus checks and a fresh semantic frame. Caret reads and captures are separate. No agent inference, OS boot, presentation latency or stock comparison is included.

| Operation | Median ms | p95 ms | Median response bytes |
| --- | ---: | ---: | ---: |
| Switch to Argo Enter code | 9.075 | 16.194 | 669 |
| Dismiss Address | 4.111 | 6.483 | 801 |
| Restore Address | 9.042 | 11.684 | 810 |
| Switch to Arena Search | 31.687 | 37.722 | 472 |
| Dismiss Search | 23.868 | 26.939 | 595 |
| Restore Search | 29.713 | 31.368 | 599 |

The inputs are different workloads. AppKit, SwiftUI on macOS, host registration and the search adapter cannot prove mobile keyboard geometry, OS scene ownership, IME composition or native platform visual fidelity. Separate regressions passed for [paired Settings and Language & Region](../.local/matched/device-_ksk3_08/raw.jsonl), [guest range edits](../.local/matched/edit-3t581e5z/raw.jsonl) and [Argo focus cleanup](../.local/matched/unpaired-vmg5neco/trace.jsonl).

## Avoiding transparent fills in Arena

The [layout renderer](../arena/layout.mm) previously issued a source-over fill for every wrapper without a background. A transparent fill has no visible effect here. The new path skips zero-alpha fills and strokes and avoids scheduling a drawing block when it has no text or visible paint. Yoga layout, descendants, clipping, bounds, mounted accessibility objects and input still run. This applies only to the Mac display list for Arena. The window title is also set just once in both test modes.

The [initial phase trace](../.local/matched/editors-8r73sbej/phases.txt) showed the difference between CPU time inside paint and wall time. On dismissal at frame 22, JS took 689 µs from receipt to writing the frame. Rust measured about 1.5 ms during paint. The next AppKit event poll took 19.026 ms. [Reusing image objects](../.local/matched/editors-hmd9222i/phases.txt) left a comparable stall. A [per-block diagnostic](../.local/matched/editors-4fs_jbj6/phases.txt) showed the cost in repeated large draws during capture. The image cache and individual block timers were removed. [With empty fills skipped](../.local/matched/editors-xzt3zsqc/phases.txt) the Search display list had 22 operations instead of 89. The poll interval includes event handling and waiting and is not a direct GPU measurement. Set PROBE_PHASES=1 on the two-editors command for the remaining diagnostic timers. The JS trace columns are stage, microseconds since last incoming message, microseconds since last marker, and serialized character count when applicable.

### Controlled comparison

Run from tools/mobile-prototype with the same isolated Server and guest checkout.

```sh
bash pin.sh python3 benchmarks/paint-cost.py
```

[Script](paint-cost.py) · [run directories and PNG hashes](../.local/matched/paint-cost-inv_eox8/runs.jsonl) · [raw request samples](../.local/matched/paint-cost-inv_eox8/samples.json) · [clear fills](../.local/matched/editors-kppzyrm5/search.png) · [skipped fills](../.local/matched/editors-iujjzuo9/search.png).

The same optimized local binary runs with PROBE_PAINT_EMPTY=1 to draw the transparent fills and with the flag absent to skip them. Four process pairs alternate which mode runs first. Same machine, revisions, data, assertions and clock definitions as the two-editor test above. Detailed tracing was off. All eight runs passed. The script requires identical screenshot hashes, recorded lifecycle, keyboard and field callbacks, and equivalent response contents excluding timing and frame identifiers. Each run uses a fresh app pair and five switches back to Arena Search. Screenshots are two on-demand captures per run. No inference, initial process launch or compilation is in these numbers.

| Arena request | n per mode | Clear median ms | Skip median ms | Clear p95 ms | Skip p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Switch to retained Search | 20 | 32.514 | 15.937 | 36.701 | 18.189 |
| Dismiss editor | 20 | 24.305 | 6.345 | 26.688 | 8.883 |
| Restore editor | 20 | 29.945 | 9.301 | 34.317 | 11.169 |
| Save screenshot | 8 | 45.388 | 10.193 | 45.771 | 10.714 |

Nearest-rank p95 is observation 19 of 20 or the maximum of eight. Samples within runs are correlated. The timing ends at the scripted caller's parsed response. It does not establish time to physical display or performance on stock platforms.

The separate Home → Profile → Language & Region → Back → Back regression produced byte-identical PNGs at all five stops. [Reference trace](../.local/matched/guest-menu-42kh2jui/trace.json) and [optimized trace](../.local/matched/guest-menu-6fb69046/trace.json) passed native progress, JS callback and lifecycle assertions. Both used the occlusion timer fallback, so no display FPS is inferred. [Accessibility regression](../.local/matched/access-lmmxcc7j/callbacks.json) passed named activation, stale-frame rejection and modal containment.

## React Native C++ view events and Arena accessibility escape

Run `python3 benchmarks/escape.py` in tools/mobile-prototype. Arena 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3, guest Home and local Search History with the same three invented entries and keyboard replay as the [two-editor case](../input/README.md). The M5 Pro, 48 GiB, macOS 27.2.1 runs the lightweight host. No OS simulator, screen reader, personal history, or network actions are involved.

[Build](../arena/events/build.sh) compiles Arena's unchanged ReactCommon BaseViewEventEmitter.cpp and header, jsi.cpp and JSCRuntime.cpp in a private library. [Source hashes](../arena/.local/events/sha256). This replaces the Rust layout deduplication check with the RN emitter's own state per mounted keyboard container. Each Yoga commit supplies LayoutMetrics. The emitter creates an actual JSI object inside a lazy JavaScriptCore runtime. [Dispatch adapter](../arena/events/dispatch.cpp) reads the four properties back into the Rust host and delivers them to the JS Fabric renderer via the existing pipe. The workload exercises repeated identical frame suppression. The payload is evaluated synchronously. In-flight event coalescing remains untested. Node still runs app JS. The host substitutes the TouchEventEmitter dispatch boundary and has no general touch implementation, RN event queue, linked Hermes app runtime or complete C++ Fabric mounting pipeline.

Arena src/screens/independent/SearchHistory/index.tsx lines 257–258 marks the backdrop inaccessible and registers onAccessibilityEscape. [Native mounting](../arena/accessibility.h) keeps the backdrop out of the accessible tree and carries the nearest mounted escape handler tag to each visible descendant. This is a host policy. The agent reads the visible searchBox-textInput element, sends escape with its identifier and observed frame, and waits for HomeScreen and the enabled menu. The private library calls BaseViewEventEmitter::onAccessibilityEscape and checks the emitted event name. The Rust host forwards the ancestor tag to ReactFabric's topAccessibilityEscape handler, which invokes Arena's onToggleModal. No backdrop tap or direct navigation call. This bypasses UIKit's RCTViewComponentView, VoiceOver gesture recognition and OS focus management. AppKit surfaces, adapter-based modal and simulated keyboard geometry remain. Android escape is unsupported.

[First failed trace](../.local/matched/escape-vqie1qx9/raw.jsonl) exposed a stale accessibility read as the keyboard layout settled. Unpinned inspection now reads the latest native tree. Both actions and explicitly pinned reads reject stale generations. Each run also checked a missing frame, an unavailable handler on Home, a hidden Home target under the modal and unchanged modal elements after rejection. Six cycles produced six distinct mounted handler tags matching JS delivery, one layout event per mounted container, cleared Search registration, null keyboard metrics and identical Home semantic and accessibility trees.

| Local scripted run | First escape ms | Five warm escape samples ms | Warm median ms | Warm median ack ms |
|---|---:|---|---:|---:|
| [A](../.local/matched/escape-3eb5qdqi/raw.jsonl) | 3.133 | 6.494, 6.748, 5.773, 6.121, 5.833 | 6.121 | 3.349 |
| [B](../.local/matched/escape-i9mm_3m4/raw.jsonl) | 3.161 | 5.990, 6.242, 6.181, 5.840, 5.720 | 5.990 | 3.363 |

Times start at the JSONL request write and include a second native element lookup. Ack ends on driver receipt of acceptance after native dispatch. Completion ends at parsing the verified 696-byte Home response. Separate keyboard, accessibility and capture assertions, app launch, opening Search and model time are excluded. First escape follows a screenshot, subsequent ones follow inspection immediately. Samples per run are correlated. No p95 or mobile comparison.

[Before opening](../.local/matched/escape-i9mm_3m4/before.png) · [Modal](../.local/matched/escape-i9mm_3m4/modal.png) · [After](../.local/matched/escape-i9mm_3m4/after.png) · [Event trace](../.local/matched/escape-i9mm_3m4/callbacks.json). Home captures were byte-identical. [Language and Region named activation](../.local/matched/access-s4x0g0zd/callbacks.json) and [two-editor history removal](../.local/matched/editors-4umdhcsk/raw.jsonl) also passed.

## Arena touch delivery and cancellation

Run from tools/mobile-prototype with the pinned Argo and Arena sources available.

```sh
PROBE_HISTORY=1 PROBE_KEYBOARD_FRAMES=1 bash pin.sh python3 benchmarks/two-editors.py
python3 benchmarks/menu-capture.py
```

Arena 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3, Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156, guest history and unpaired Enter Code on the same M5 Pro, 48 GiB, macOS 27.2.1. Guest iOS-style taps now take the following path by default.

1. The agent targets a semantic control. The Mac host hit-tests the contact against Yoga rectangles and resolves its mounted tag. Rust requests one down and end pair. For cancelTouch the caller supplies the observed frame and button id. Rust checks the center hit and requests down and cancel instead.
2. [Native dispatch](../arena/events/dispatch.cpp) uses installed BaseTouch.cpp and TouchEventEmitter.cpp with the C++ HostPlatformTouch. This supersedes the earlier TouchEventEmitter substitute. The [private core EventEmitter boundary](../arena/events/react/renderer/core/EventEmitter.h) consumes payloads synchronously. JSI and JavaScriptCore construct and serialize the actual touch arrays, target, coordinates and timestamps. [Compiled sources](../arena/.local/events/sha256).
3. [JS contact delivery](../arena/contact.mjs) checks the pair and dispatches topTouchStart plus topTouchEnd or topTouchCancel to the mounted ReactFabric renderer. The renderer negotiates and releases a responder. The host verifies the responder tag. The installed [Pressability sources](../arena/.local/lifecycle/sha256) run through usePressability on the Button host binding. Only the release path calls the registered app action. The cancel reply waits for responder release and returns the current tree. No artificial duration is inserted.
4. [Callback trace](../.local/matched/editors-kzoymbog/arena.json) shows four grants, one termination and three releases. The attempted cancellation with an old frame failed. Cancellation on the current frame left the generation, tree, selection, pixels and history map unchanged. Releasing on the same Fabric tag removed just basketball and wrote history once. The subsequent dismissal and restoration preserved the edited query and remaining history. [Before](../.local/matched/editors-kzoymbog/search.png) · [Cancelled](../.local/matched/editors-kzoymbog/cancelled.png) · [Released](../.local/matched/editors-kzoymbog/deleted.png).

| Agent request | [Run 1](../.local/matched/editors-752gomkq/raw.jsonl) ms | [Run 2](../.local/matched/editors-_6invimh/raw.jsonl) ms | [Run 3](../.local/matched/editors-kzoymbog/raw.jsonl) ms | Median ms | Reply bytes |
|---|---:|---:|---:|---:|---:|
| First Search tap to focused layout | 139.266 | 141.180 | 140.916 | 140.916 | 692 |
| Cancel middle delete contact | 0.580 | 0.677 | 0.613 | 0.613 | 796 |
| Tap middle delete to revised list | 3.570 | 3.523 | 3.522 | 3.523 | 689 |
| Tap backdrop to Home | 3.633 | 3.692 | 3.829 | 3.692 | 696 |

Three fresh two-app processes. First run explicitly enabled PROBE_TOUCH=1, the others used the same path by default. Time covers driver write through parsing the returned semantic state. The cancel response has no paint requirement. Launch, model overhead, later assertions and screenshots excluded. No p95 estimate from three samples. [Menu regression](../.local/matched/guest-menu-e3_6uxqi/trace.json) shows four responder grants and releases through Language and Region and Back. Its five captures match the prior [guest reference](../.local/matched/guest-menu-6fb69046/trace.json). The occluded window used timer fallback. [Escape](../.local/matched/escape-gc2285j_/callbacks.json), [named activation](../.local/matched/access-5_kwuej3/callbacks.json) and [eight paint comparisons](../.local/matched/paint-cost-e8u90bly/samples.json) passed. The paint comparison ignores per-process contact timestamps and retains the original traces.

Host limits include synthetic single contacts with no physical hold time, drag, move, multitouch, native gesture arbitration, UIKit input queue, real TouchableOpacity animation or OS keyboard. Feature flags disable pointer hover, Android sound is unused, and Fabric host refs supply measurement. Accessibility activation remains separate. PROBE_TOUCH=0 explicitly selects the old guest callback path. Argo, the forced upgrade checkpoint and Android-state mode retain their prior input routes. No matched mobile speed or fidelity conclusion follows.

## Retaining a press across movement

From tools/mobile-prototype run `python3 benchmarks/move.py` for Arena 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3 on the same M5 Pro, 48 GiB, macOS 27.2.1. This extends the preceding single-contact guest path with ordered move samples.

The agent's moveTouch request takes a current frame number in at, a target id and offsets. Each [x,y] pair is a displacement in points from the initial control center, independent of the previous sample. One to 32 points are accepted. The last point also supplies the release location. The host rejects off-viewport paths before delivery. The returned pressed flag reports whether the framework actually called the bound onPress. When an action causes a new render, the agent can wait for its until condition in the same request. This operation expects a state-changing press or a suppressed release.

The C++ emitter calls onTouchMove with a stable original tag and updates page, screen and local coordinates. The dispatch adapter forwards every sample without queue coalescing. [Measurement bridge](../arena/measure.mjs) defers the first Fabric move until the grant's native measurement callback has populated the responder bounds. [Contact handling](../arena/contact.mjs) checks ownership. Installed RN Pressability.js decides whether to press, using its own hit slop and retention logic. No fixed delay. The input is a synthetic batch on a hosted surface. Timing between samples, physical dragging, competing scroll gestures, animations, UIKit, Android and multiple simultaneous fingers remain outside this proof.

Arena's 30-point middle delete button has a 15-point half-width plus the 20-point RN left retention offset. Release exactly 35 points left was suppressed. Moving 50 points down onto the next delete button also left all entries intact. Returning to 34 points left after crossing that adjacent button triggered only the original delete. [Signals and coordinates](../.local/matched/move-qqkql83d/callbacks.json) show leave, re-entry, release and one local storage update. [Before](../.local/matched/move-qqkql83d/before.png) and [outside release](../.local/matched/move-qqkql83d/outside.png) matched byte for byte. [After re-entry](../.local/matched/move-qqkql83d/reentered.png) shows rookie and local remaining.

| Path | [Run 1](../.local/matched/move-uhtyjnnb/raw.jsonl) ms | [Run 2](../.local/matched/move-2azka24o/raw.jsonl) ms | [Run 3](../.local/matched/move-qqkql83d/raw.jsonl) ms | Median ms | Median ack ms |
|---|---:|---:|---:|---:|---:|
| Left boundary | 1.005 | 1.078 | 1.047 | 1.047 | 0.163 |
| Adjacent button | 0.566 | 0.645 | 0.493 | 0.566 | 0.111 |
| Exit, return, exit again | 0.785 | 0.623 | 0.573 | 0.623 | 0.212 |
| Exit, re-enter, delete | 3.784 | 3.701 | 3.766 | 3.766 | 0.178 |

Three fresh processes, same sequence on already open Search. Wall time runs from scripted JSONL write to parsed tree, including the measurement callback. Ack ends on driver receipt of native acceptance. Suppressed paths returned 705 bytes without a new paint. Deletion returned 598 bytes after the revised tree. Separate captures, launch, subsequent assertions and model time excluded. No p95 or mobile speed comparison. [Discarded pilot](../.local/matched/move-ky5nmlrr/raw.jsonl) exposed an acknowledgement leaking from a rejected offscreen input into the next request. The native path now acknowledges only accepted contacts. Tests require zero acknowledgements on rejection and exactly one in the timed interval on success.

[Escape](../.local/matched/escape-j0siqwf_/raw.jsonl), [Language and Region](../.local/matched/guest-menu-ql1b_61b/trace.json) and [two-app cancellation and editing](../.local/matched/editors-y2_3gm9t/raw.jsonl) also passed.

## Appearance delivery while another app owns input

Run `bash pin.sh python3 benchmarks/device.py --appearance` with the private Server ready. The script creates an isolated Argo preference key. Arena does not inherit the flag. Both retained processes accept read-only `inspect` with a scene state. A pre-switch frame can become stale during backgrounding. Read the retained tree before applying a trait.

```jsonl
{"op":"inspect","app":"argo","full":true}
{"op":"systemAppearance","app":"argo","value":"dark","at":7,"full":true}
```

Replace 7 with the returned frame. The test requires a stale request to fail and Back to remain unavailable while hidden. Argo's simulated window trait can reach the compiled RCTAppearance observer and Appearance.js while AppState is background. This is a host policy for a running process. Suspension, UIKit trait scheduling and device-wide theme propagation remain unverified. Arena rejected the operation in this earlier trial. The next trial adds the Arena path.

[Raw scripted trial](../.local/matched/device-f6kl3rzm/raw.jsonl) · [Argo events](../.local/matched/device-f6kl3rzm/argo.json) · [Arena events](../.local/matched/device-f6kl3rzm/arena.json) · [Standard regression](../.local/matched/device-_syrbae5/raw.jsonl)

Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156 and Arena 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3 on M5 Pro, 48 GiB, macOS 27.2.1, prebuilt Mac hosts. Five round trips. Each [Language & Region](../.local/matched/device-f6kl3rzm/language.png) capture stayed byte-identical during hidden updates. On each foreground the script checked the Composer tree, [dark](../.local/matched/device-f6kl3rzm/resume-0.png) or [light](../.local/matched/device-f6kl3rzm/resume-2.png) capture and encrypted resume. Repeated dark did not change the frame or emit a callback.

| Operation | Samples in order, ms | Median ms |
|---|---|---:|
| Hidden inspect | 0.139, 0.122, 0.094, 0.095, 0.138 | 0.122 |
| Effective trait change | 4.782, 2.994, 2.550, 2.971 | 2.983 |
| Duplicate dark acknowledgment | 0.319 | 0.319 |
| Return to Argo Composer | 5.026, 4.686, 4.436, 4.276, 4.691 | 4.686 |
| Return to Arena Language & Region | 6.628, 5.406, 5.158, 6.651, 5.536 | 5.536 |

Request write to parsed full reply on the persistent pipe. Hidden inspect replies were 878–879 bytes and effective changes 927–929 bytes. No model dispatch, launch, screenshot or physical presentation in these samples. Single trial, no p95 or stock comparison.

## Both apps receive the window trait

The current `bash pin.sh python3 benchmarks/device.py --appearance` advances the previous trial on the same hardware and revisions. It sends two separately guarded requests in sequence, one per retained window. There is no atomic global broadcast. The driver reads each frame first. It delivers dark, dark, light, dark, light while paired Argo Composer is hidden and guest Arena Language & Region is active. Both native modules and both JS listeners emitted exactly four changes. The duplicate emitted none.

[Guest loading](../arena/guest.mjs) now runs Arena's own CombinedProvider, ThemeContext and light and dark definitions. The former pass-through provider and hardcoded useTheme binding are removed. CombinedProvider initializes ThemeProvider with DEFAULT_LIGHT_THEME. Its React state is independent of RN appearance. The host exposes the RN colorScheme without attributing an Appearance preference to Arena. [Loaded sources and events](../.local/matched/device-wxo_oncw/arena.json) · [Remaining guest adapters](../.local/matched/device-wxo_oncw/arena-adapters.json) · [Argo events](../.local/matched/device-wxo_oncw/argo.json).

[Build](../lifecycle/build.sh) compiles each app's installed RCTAppearance.mm and JS utilities separately. [Arena source hashes](../arena/.local/lifecycle/appearance.sha256) · [Argo source hashes](../.local/lifecycle/appearance.sha256). The [private trait implementation](../lifecycle/Appearance.inc) supplies the window and notifications. The simulated NativeAppearance endpoint and React Native emitter bridge remain. For Arena the host requests a semantic frame after the listener runs. That acknowledgment establishes RN cache delivery only. It does not establish an app-requested repaint or physical presentation.

[Arena before](../.local/matched/device-wxo_oncw/language.png) and [after dark](../.local/matched/device-wxo_oncw/language-hidden-0.png) share SHA-256 1cf1f3f61a511c909c20ed9ee4b745520aac46592fe70ef04c2fd23d2aafd0d4. All five captures matched. Argo's [dark](../.local/matched/device-wxo_oncw/resume-0.png) and [light](../.local/matched/device-wxo_oncw/resume-2.png) captures differed. AppKit output only. No comparison against stock system controls, status bars or hardware.

| Script write to parsed full reply | Four effective changes, ms | Median ms | Duplicate ms | Reply bytes |
|---|---|---:|---:|---:|
| Hidden Argo | 5.320, 2.925, 3.018, 2.581 | 2.971 | 0.345 | 927–929 |
| Active Arena | 2.675, 1.833, 1.967, 1.923 | 1.945 | 0.221 | 357–358 |

[Raw trial](../.local/matched/device-wxo_oncw/raw.jsonl) · [Ordinary switch regression](../.local/matched/device-orkl_ajh/raw.jsonl) · [Argo preference regression](../.local/matched/appearance-05ja_wt6/raw.jsonl). One scripted trial, warm processes. Launch, capture and model time excluded. Different tasks and reply sizes preclude speed comparisons. No p95.

## Shared appearance and cold process inheritance

Run `bash pin.sh python3 benchmarks/shared-style.py` from tools/mobile-prototype with pair-local ready. This uses the preceding revisions, guest state and hardware. The driver allocates a private preference key. Omit app to address all retained windows. Supply the current frame map for a guarded change.

```jsonl
{"op":"systemAppearance","value":"dark"}
{"op":"open","app":"argo"}
{"op":"open","app":"arena"}
{"op":"systemAppearance","value":"light","at":{"argo":3,"arena":10}}
```

The example numbers illustrate frame references. Read both current frames with inspect first. A stale frame fails before dispatch. The [driver](../device.py) stores the style for its own lifetime, writes both requests before waiting, drains replies and returns each window's base frame, delta and lifecycle state. A failure after dispatch reports incomplete delivery with per-app errors. There is no rollback. Reissue without at to reconcile both windows and inspect afresh if the returned base differs from the cached frame. Per-app requests remain local overrides of the simulated input and do not set future launch defaults.

The [Rust host](../main.rs) seeds the private trait before creating the RCTAppearance observer and passes native scheme readback to the JS child at startup. [Initial dark Settings](../.local/matched/shared-style-amtt395t/initial-dark.png) and [System restored](../.local/matched/shared-style-amtt395t/restored-dark.png) matched byte for byte. [Explicit Light](../.local/matched/shared-style-amtt395t/override-light.png) survived [process replacement](../.local/matched/shared-style-amtt395t/relaunch-light.png) under dark. Arena's own [Language & Region](../.local/matched/shared-style-amtt395t/final-arena.png) stayed light. The trial also checked stale and invalid requests, duplicate suppression and background delivery with both apps in each lifecycle state.

[Raw requests, deltas and times](../.local/matched/shared-style-amtt395t/raw.jsonl) · [Per-window regression](../.local/matched/device-cj138s0r/raw.jsonl)

One scripted session, prebuilt hosts, M5 Pro, 48 GiB, macOS 27.2.1. First open to Settings 508.72 ms. Opening Arena to Home, including hiding Argo, took 788.80 ms. Returning to retained Settings took 19.39 ms. Reopening Argo after process exit took 382.21 ms. One observation each, no OS boot. The following 20 warm changes alternated light and dark on hidden Settings and foreground Language & Region. Wall time covers request write through both parsed semantic deltas, including frame preflight. Excludes model dispatch, screenshots and physical presentation.

| Samples in order, ms | Median | Nearest-rank p95 |
|---|---:|---:|
| 14.011, 13.883, 11.863, 11.039, 10.907, 10.350, 9.685, 10.482, 9.638, 10.526, 10.395, 10.117, 10.229, 9.829, 9.665, 9.273, 9.784, 13.532, 13.211, 12.312 | 10.439 | 13.883 |

Requests were 79–81 bytes and combined replies 445–451 bytes. The p95 is the second slowest sample in a single run. Median Rust paint and post-layout handling was 8.729 ms for Argo and 1.094 ms for Arena. Median wall time beyond the slower per-app handler was 0.239 ms, including preflight and serialization. These are overlapping host intervals. No stock timing or mobile rendering equivalence is implied.
