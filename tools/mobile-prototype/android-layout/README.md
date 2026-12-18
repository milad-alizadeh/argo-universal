> Written before the port to Kotlin and TypeScript (18 December 2026). The findings stand; commands that name `.py` files, `run.sh --agent`, `device.py` or the Rust host no longer exist. Current use: [README](../README.md).

# Android EditText in Arena Search

From tools/mobile-prototype, with pair-local ready through Argo Runs, run the normal case. Set PROBE_REPLAY_OLD_TEXT=1 too for the delayed-render regression. Substitute android-state/ime.sh to test five keyboard and Back cycles.

```sh
PROBE_LAYOUTLIB=1 bash android-state/text.sh
```

This opt-in path uses the installed Android Studio JBR, Layoutlib, arm64 native libraries, ICU, fonts and framework_res.jar. It reads SDK android-36/build.prop and supplies arm64 ABI properties. No emulator, Gradle build, Android application install or network is involved. To separate local Java compilation from first use, run `bash android-layout/run.sh --compile` first. The peer stays alive for the Arena process and reads commands from a private pipe. Java sources are recompiled locally when newer than the cached class.

## What runs

Arena 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3 uses its real src/components/SearchBox/index.tsx in the existing offline guest route. Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156 uses the paired Settings route. The editable SearchBox maps through the existing React Native host Address adapter. Yoga supplies bounds. The Arena paint adapter forwards the hint, controlled value, font family, font size and colors. The Java peer loads GTAmerica-Regular.otf directly from Arena's Android assets. It constructs android.widget.EditText, applies the measured layout parameters and requests focus. It uses the Android selection API and the field's own onCreateInputConnection and commitText, then reports actual focus, text and selection. EditText.draw renders a Canvas into an Android Bitmap. The host composites that PNG at the Yoga bounds. The editable field uses no NSTextField in this mode. Other surfaces and surrounding chrome still use the Mac host.

The initial implementation relayed whole replacements to a separate RN watcher process. The mounted watcher section below describes the current Layoutlib path. The separate watcher still serves the non-Layoutlib test lane. This does not load ReactEditTextManager or the complete RN Android view hierarchy. The local layout bridge supplies an Android Material Light resource resolver, a 2x portrait display, single-line configuration, explicit text gravity, no field background and a hidden blinking cursor. The app still owns the surrounding border. No real system IME, touch selection handles, device services, clipboard, platform window or OS task switching. Keyboard insets remain test inputs. The host validates composed-character boundaries. Non-editor render paths are unchanged.

The bridge reported missing device feature flag storage, an unresolved normal textStyle enum and a Parcel native pointer warning during input. Native Android IPC is unverified. The test requires successful commitText and checks actual returned text, focus, selection, callback order and pixels. A disconnected Java peer currently terminates the host. There is no automatic desktop editor fallback. This is a framework component result, with no matched stock-device claim.

## Local results

M5 Pro, 48 GiB, macOS 27.2.1. [Normal requests](../.local/matched/android-text-4o5l09ew/raw.jsonl) · [Framework operations](../.local/matched/android-text-4o5l09ew/layoutlib.json) · [Callback order](../.local/matched/android-text-4o5l09ew/trace.json) · [Selected emoji](../.local/matched/android-text-4o5l09ew/before.png) · [After five Settings round trips](../.local/matched/android-text-4o5l09ew/return.png). The two captures match byte for byte.

Persistent scripted driver wall time starts at JSONL write and ends after parsing the full semantic reply. No model or screenshot time. The first Search tap to focus and inset took 838.018 ms including JVM startup, framework initialization and first paint with Java compilation cached. First edit took 21.978 ms. Subsequent replacement, same-length replacement and clear took 8.107, 7.089 and 7.978 ms, median 7.978 ms. Replies were 495–601 bytes. Selection, repeat and collapse took 7.635, 0.390 and 7.080 ms. Java draw commands including layout and PNG encoding had median 1.121 ms across 36 draws, excluding IPC, decoding and presentation. These are distinct operations in one run. They do not establish frame rate or tail latency.

[Forced stale render run](../.local/matched/android-text-aoy_lzo2/raw.jsonl) · [Four protected edits](../.local/matched/android-text-aoy_lzo2/counter.json) · [Android field trace](../.local/matched/android-text-aoy_lzo2/layoutlib.json) · [Keyboard and Back](../.local/matched/android-ime-d88v6ino/trace.json). The first Back hides the supplied inset. The second reaches the modal without an app listener. The modal remains visible until Arena's own dismissal action.

## Attached field accessibility

The Layoutlib path now attaches an Android FrameLayout to ViewRootImpl and adds the field at its Yoga position. WindowBounds supplies the measured root size because the offscreen host has no OS relayout pass. Android computes clipping and reports bounds in 786 × 1520 display pixels. Only this field has the Android accessibility path. The bundled framework resource archive supplies the selection handle assets. The parent is focusable so dismissing input can transfer focus to it. Without that transfer Android immediately refocused the only eligible child.

Use the existing persistent device.py channel with PROBE_LAYOUTLIB, PROBE_ANDROID_STATE and PROBE_ANDROID_IME set to 1. After opening Arena Search, use the first request to read the node. The second example assumes the query is Rékie 🏀. For a pinned write include the numeric at field with the observed frame.

```json
{"op":"accessibility","app":"arena","target":"search"}
{"op":"selectRange","app":"arena","target":"search","start":6,"length":2,"via":"accessibility"}
```

The first request calls createAccessibilityNodeInfo. The returned selection uses UTF-16 start and end. Android reports the Search hint and [-1,-1] for the empty field. The second request takes start and length and calls View.performAccessibilityAction with ACTION_SET_SELECTION. A rejected action fails instead of selecting directly. Successful selection goes through the Kotlin watcher and React callback. The full unscoped accessibility tree still uses the prototype's host adapter. This is direct in-process View access. TalkBack, accessibility service IPC, Android OS window ownership and full-screen accessibility traversal remain untested.

[Normal run](../.local/matched/android-text-ykqla49h/raw.jsonl) · [Native actions](../.local/matched/android-text-ykqla49h/layoutlib.json) · [Before](../.local/matched/android-text-ykqla49h/before.png) · [Return](../.local/matched/android-text-ykqla49h/return.png) · [Stale render replay](../.local/matched/android-text-xz0skkw0/counter.json) · [Five blur and refocus cycles](../.local/matched/android-ime-84bfw6lx/raw.jsonl) · [Separate clipping control](../.local/matched/android-text-geuhjhf1/visibility.json). Reproduce the clipping control with `python3 android-layout/visibility.py`. Moving the field past the right edge made Android report visible=false. Moving it back restored visibility and preserved the selection.

Same hardware, revisions and JSONL measurement boundary as above. Ten successful field reads including five immediately after app switches took 2.829, 1.054, 0.644, 3.387, 3.720, 3.779, 3.654, 3.528, 0.430 and 0.424 ms, median 3.108 ms, 273–289 bytes. Selecting the emoji took 19.905 ms and collapsing the selection took 8.377 ms, one sample each. The subsequent independent node reads reported [6,8] and [2,2]. The populated field measured [98,134,660,218] versus [98,134,728,218] when empty. No stock performance comparison.

## Android touch dispatch in Arena Search

The same text test now drives the attached field after the fifth return from Settings. Use the accessibility response's screenBoundsPx to target the focused field in display pixels. The following example uses the measured populated bounds [98,134,660,218]. Optional at pins the observed frame. Optional cancel=true changes the terminal event to ACTION_CANCEL.

```json
{"op":"fieldTouch","app":"arena","target":"search","xPx":99,"yPx":176}
```

The host sends screen coordinates to the Layoutlib FrameLayout. Android dispatches a touchscreen MotionEvent down followed immediately by up or cancel. Android's own hit testing and EditText determine the UTF-16 selection. The host sends the observed range through the Kotlin watcher and waits for the React selection commit when it changes. The response contains the caret and semantic state. The test also reads AccessibilityNodeInfo independently. No OS input injection, keyboard service, drag, multi-touch or other screen controls are covered by this command.

[Normal samples](../.local/matched/android-text-jb6ezb6w/raw.jsonl) · [Native dispatch](../.local/matched/android-text-jb6ezb6w/layoutlib.json) · [Fabric sequence](../.local/matched/android-text-jb6ezb6w/trace.json) · [Delayed-render samples](../.local/matched/android-text-boztjn0b/raw.jsonl). Same hardware, revisions and JSONL timing boundary as above. Both runs rejected a stale write and a down at x=97. Cancellation at x=99 preserved offset 2 in 1.520 and 1.283 ms. Taps at x=99 and x=659 moved the caret to offsets 0 and 8. Normal wall times were 12.204 and 7.953 ms, with separate node reads of 0.374 and 0.472 ms. In the delayed-render configuration they were 9.573 and 7.731 ms, with node reads of 0.378 and 0.450 ms. The delay test replays stale text renders on edits only. One sample per action per configuration does not support a throughput or speedup claim.

## Two Android siblings in Arena Search

Run `PROBE_LAYOUTLIB=1 bash android-state/ime.sh` in tools/mobile-prototype. The offline guest uses the isolated history rows rookie, basketball and local. After five keyboard cycles, the driver targets button.searchbox-crossbutton in Arena's SearchBox. The app mounts this TouchableOpacity only for nonempty queries. The Layoutlib adapter places an Android ImageButton beside EditText in the same FrameLayout at the Yoga bounds. Android PathParser and Canvas rasterize the SVG path produced by Arena's actual SearchCrossIcon. The parser handles this single round-stroked path and full 20 by 20 clip only. The Mac surface composites the two Android bitmaps and still draws the surrounding UI.

The driver injects touchscreen events at the target center. Android dispatches through the root, and the peer drains ready Handler callbacks. In the original run Rust required exactly one Android click before forwarding the action slot to the existing Arena clearInput handler. The responder path below supersedes that shortcut. Cancellation requires zero clicks. This mapping is specific to the Search cross button. It bypasses the full React Native TouchableOpacity implementation and does not reproduce opacity animation or OS input injection. The history-row delete buttons are outside this path.

[First run](../.local/matched/android-ime-qyyzw_fi/raw.jsonl) · [Repeat](../.local/matched/android-ime-lmv1953i/raw.jsonl) · [Android event counts](../.local/matched/android-ime-lmv1953i/trace.json) · [Before](../.local/matched/android-ime-qyyzw_fi/before-clear.png) · [Cancelled](../.local/matched/android-ime-qyyzw_fi/cancelled.png) · [Cleared](../.local/matched/android-ime-qyyzw_fi/cleared.png) · [Paired Settings switching regression](../.local/matched/android-text-zmv8d2zx/raw.jsonl).

Same machine and pinned Arena revision as above. Scripted JSONL command to Rust acknowledgement after the Android click took 6.849 and 7.259 ms. Command through the parsed 785-byte response with empty query and removed button took 12.227 and 12.455 ms. Cancellation took 1.542 and 1.683 ms and left the tree and PNG unchanged. Stale cancellation and a second tap on the removed control both failed as expected. Two samples only, excluding model and capture time.

### React Native responder path for the clear button

The same command now observes MotionEvent coordinates and terminal action on the Android ImageButton. Its listener returns false so Android processes the event. The host checks the click count and routes the observed position and end or cancel through the installed C++ TouchEventEmitter using the mounted Fabric tag. React Native's responder and Pressability modules run with the Android platform branch. They alone dispatch the clear button's application onPress. The direct action-slot call has been removed for this control.

The bridge batches a stationary down and end or cancel after Android dispatch. It converts the contact to layout points. The original samples below used C++ dispatch time. The current implementation preserves Android event times as described in the next section. The move extension below covers the clear button. Long presses remain unsupported. Android touch sound requests are counted and suppressed locally. The component adapter still replaces the full TouchableOpacity view and its opacity animation. These results cannot establish Android OS or full RN parity.

[First run](../.local/matched/android-ime-hn_iaj_y/raw.jsonl) · [Repeat](../.local/matched/android-ime-40c3oduh/raw.jsonl) · [Native and RN events](../.local/matched/android-ime-40c3oduh/trace.json) · [Before](../.local/matched/android-ime-40c3oduh/before-clear.png) · [Cancel](../.local/matched/android-ime-40c3oduh/cancelled.png) · [Cleared](../.local/matched/android-ime-40c3oduh/cleared.png) · [Paired switching and delayed renders](../.local/matched/android-text-3ol5xxzh/raw.jsonl).

Same machine and pinned guest workload. The two scripted JSONL runs took 6.961 and 7.325 ms to Rust acknowledgement after Android dispatch and writing the contact batch. Through the parsed 785-byte response with empty query and removed button, times were 12.323 and 12.708 ms. Cancellation through the unchanged response took 2.535 and 2.632 ms. Assertions cover the Fabric responder tag, grant and termination with zero calls, grant and release with one call, and identical captures on cancellation. No model or screenshot time is included in these samples.

### MotionEvent timing

Run `PROBE_LAYOUTLIB=1 bash android-state/ime.sh`. The Layoutlib JVM uses the local monotonic clock for its Choreographer time base. The host sets the session boot origin to zero after RenderAction initialization and holds the preview frame delta at zero. This avoids a negative uptime from an uninitialized preview clock. The Handler queue receives nanoseconds. The ImageButton listener forwards getEventTimeNanos for both edges to Rust and the installed C++ TouchEventEmitter via HighResTimeStamp. The test compares both emitted timestamps, changedTouches and Pressability signals against the observed Android times. MotionEvent.obtain takes milliseconds here, so two edges in one millisecond can share a timestamp. There is no sleep between edges. This host clock does not simulate an OS boot or display scheduler.

[First trace](../.local/matched/android-ime-qll58g81/trace.json) · [Repeat trace](../.local/matched/android-ime-r2gocn2_/trace.json) · [First timings](../.local/matched/android-ime-qll58g81/raw.jsonl) · [Repeat timings](../.local/matched/android-ime-r2gocn2_/raw.jsonl). The two cancellations each spanned one millisecond of event time. Both releases shared the down timestamp. Same scripted workload and JSONL boundaries as above. Driver acknowledgement took 7.121 and 6.723 ms. Tap to updated state took 12.581 and 12.029 ms. Cancellation took 2.699 and 2.701 ms. These two samples measure the local driver and app, excluding model time. The [paired switching regression](../.local/matched/android-text-f8v38ubu/counter.json) passed after changing the Rust stale-update log to a single pipe write to avoid interleaving with JS.

### Dragging off the clear button

Run `bash android-state/drag.sh` from tools/mobile-prototype. The local Arena guest uses the same revision and history fixture as the keyboard test. On a populated Search screen, use the current frame in place of the example number.

```json
{"op":"moveTouch","app":"arena","target":"button.searchbox-crossbutton","at":42,"offsets":[[-4,0],[-20,1],[-55,1]]}
```

The Android path accepts 1–32 offsets relative to the button center in layout points. The host rejects paths outside the viewport before injecting a down. The shared Android FrameLayout dispatches down, move and up to the ImageButton. Its listener records each action, pixel coordinates and event time. Rust forwards the observed path through the C++ emitter. React Native measures the granted responder and evaluates its own press retention rectangle. Android's click count and React Native's callback count are asserted separately. This is single-pointer batched input with immediate release at the last point. It does not cover timed motion, arbitrary controls, re-entry, scrolling, long presses or an OS input service.

[Raw driver rows](../.local/matched/android-drag-usnzo1qd/raw.jsonl) · [Android, Fabric and Pressability](../.local/matched/android-drag-usnzo1qd/trace.json) · [Before](../.local/matched/android-drag-usnzo1qd/before.png) · [Outside](../.local/matched/android-drag-usnzo1qd/outside.png) · [Inside](../.local/matched/android-drag-usnzo1qd/inside.png). The outside path produced zero clicks and zero callbacks in five trials. The first before and outside captures matched byte for byte. Moving within the button at offsets [-3,1] and [2,-1] produced one click and one callback in each of five trials, and removed the clear button. Each event's coordinates and timestamp were checked. [Stationary cancel and tap](../.local/matched/android-ime-wgwtx20x/trace.json) and [paired app switching](../.local/matched/android-text-rqv_i1d5/raw.jsonl) also passed.

M5 Pro, macOS 27.2.1, preopened Search. Scripted JSONL write through parsed full response with no capture, model or gesture pacing. The first iteration is included. Outside responses took 3.458, 4.842, 4.155, 4.174 and 4.258 ms, median 4.174 ms, 888–889 bytes. Inside responses took 17.666, 5.696, 5.392, 5.223 and 5.366 ms, median 5.392 ms, 798–799 bytes. Median acknowledgement after Android delivery and sending the batch to React Native was 3.717 ms outside and 0.451 ms inside. The paths were always tested outside first after typing, then inside. These measurements do not establish relative platform speed.

### Clear control re-entry and Android opacity replay

Run `PROBE_LAYOUTLIB=1 bash android-state/drag.sh`. Arena 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3 Search now uses its installed React Native TouchableOpacity class for searchBox-crossButton in the Android Layoutlib lane. Other touchables still use adapters. The initial equal-click assertion failed on every re-entry. An Android ImageButton loses the click on exit, while RN Pressability sends a press after returning. The test checks these separately. Only RN invokes Arena's clearInput. [Trace](../.local/matched/android-drag-xj3cj0b_/trace.json) · [Before](../.local/matched/android-drag-xj3cj0b_/before.png) · [Release outside](../.local/matched/android-drag-xj3cj0b_/outside.png) · [Release after return](../.local/matched/android-drag-xj3cj0b_/reentered.png).

M5 Pro, 48 GiB, macOS 27.2.1. Five ordered cycles in one open guest Search process, including first samples. [Raw JSONL](../.local/matched/android-drag-xj3cj0b_/raw.jsonl) records scripted write to parsed semantic response. Ack follows Android dispatch and forwarding to RN. No model, screenshot, replay or simulated gesture duration in these measurements.

| Path | Android clicks / RN presses per trial | Median ack ms | Wall samples ms | Median wall ms | Response bytes |
| --- | --- | --- | --- | --- | --- |
| Exit | 0 / 0 | 3.681 | 3.373, 4.333, 4.116, 3.965, 4.347 | 4.116 | 888–889 |
| Inside | 1 / 1 | 0.407 | 12.560, 5.200, 4.735, 4.870, 4.922 | 4.922 | 798–799 |
| Return | 0 / 1 | 3.874 | 8.948, 8.613, 8.815, 8.347, 8.599 | 8.613 | 798–799 |

The RN Animated.View boundary uses the existing host button. Animated.Value holds the initial opacity only, reset is inert, and timing invokes the installed Animation and TimingAnimation configuration path with RN Easing. NativeAnimatedHelper forwards the requested driver flag. Color, animated props, debug overlays and feature flags are unused on this path. The Kotlin replay compiles Arena's unchanged AnimationDriver and FrameBasedAnimationDriver with minimal map, scalar node, callback, exception, logging and debug bindings. Each of the [40 requests](../.local/matched/android-drag-xj3cj0b_/virtual-opacity.json) runs independently to completion from the opposite endpoint on a virtual 60 Hz clock. The first return and release curves are applied to the captured SVG in a separate Layoutlib FrameLayout via View.setAlpha. [Start](../.local/matched/android-drag-xj3cj0b_/alpha-00.png) · [Pressed](../.local/matched/android-drag-xj3cj0b_/alpha-09.png) · [Restored](../.local/matched/android-drag-xj3cj0b_/alpha-25.png). All 26 [normalized alpha sums](../.local/matched/android-drag-xj3cj0b_/pixels.json) were within 0.015 of target. Live interruption, unmount during fade, native animation graph, display scheduling and stock Android comparison remain unverified. A quick release may remove this icon before those frames display.

[Keyboard and cancel regression](../.local/matched/android-ime-6uyag6cv/trace.json) and [paired Argo switching](../.local/matched/android-text-o_cdsxym/raw.jsonl) passed separately.

### Mounted Android opacity and interruption

Run `bash android-state/drag.sh` from tools/mobile-prototype. Same guest, hardware and timing definitions as above. This extends the offline replay. On the live Search clear control, Rust forwards each RN timing configuration in order to the existing editor JVM. That JVM runs the Kotlin FrameBasedAnimationDriver against System.nanoTime, sets View.alpha and draws the mounted Android FrameLayout into a clipped bitmap. The AppKit display list retains the resulting icon. Removal stops the host clock, drops its target and resets the Android scalar. This path covers one mounted opacity value. The RN animated node graph, RN Android ViewManager, system Choreographer, physical presentation and long gestures remain outside the proof. Events still arrive in batches.

[Before](../.local/matched/android-drag-mhilvydn/before.png) · [During](../.local/matched/android-drag-mhilvydn/fading.png) · [Settled](../.local/matched/android-drag-mhilvydn/outside.png) · [Cleared](../.local/matched/android-drag-mhilvydn/reentered.png) · [Frame and callback trace](../.local/matched/android-drag-mhilvydn/trace.json). Full-screen grayscale differences were confined to the mounted icon. Settled PNG matched before byte for byte. The first release measured 252.929 ms from driver start to final sample, with 15 opacity values including the initial value. All 14 callbacks used the host timer fallback. The next exit was interrupted after reaching 0.31378, returning to 0.2 on press. All ten removals ended the active schedule. [Keyboard cancel](../.local/matched/android-ime-ti0ebcur/trace.json) and [Argo switching](../.local/matched/android-text-367lhhpn/raw.jsonl) passed separately.

The Rust loop now consumes consecutive queued opacity messages before returning to AppKit. [One message per loop](../.local/matched/android-drag-n043ur_a/raw.jsonl) and [drained queue](../.local/matched/android-drag-mhilvydn/raw.jsonl) used five cycles per run in fixed order. Local verification overlapped testing. These small samples include the first iteration and cannot isolate causality. Response time ends at semantic state, which can precede fade completion. Screenshots and waits for intermediate alpha were separate commands.

| Path | Previous median ms | New median ack ms | New wall samples ms | New median ms |
| --- | --- | --- | --- | --- |
| Exit | 11.282 | 3.876 | 8.583, 5.413, 4.715, 6.529, 5.217 | 5.413 |
| Inside | 11.846 | 3.743 | 16.669, 11.297, 11.629, 13.382, 12.803 | 12.803 |
| Return | 22.645 | 3.823 | 12.789, 12.659, 12.799, 10.343, 14.126 | 12.789 |

### Held touch across paired app switches

From tools/mobile-prototype run `bash android-state/hold.sh` with the existing isolated pair-local Run ready. Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156 Settings and Arena 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3 guest Search run as separate retained host processes. On the persistent device.py JSONL pipe use `{"op":"touchDown","app":"arena","target":"button.searchbox-crossbutton","at":12}` with the current inspect frame in place of 12. Finish with touchUp or cancelTouch at the current frame. The response contains held while active. The input guard rejects a second pointer, stale release, editing during a hold, and input to a blurred or background window.

A single Android MotionEvent now reaches the mounted FrameLayout per edge. Android downTime and hit target survive across calls. Each observed event goes through RN's C++ TouchEventEmitter, Fabric, Pressability and TouchableOpacity. The host cancels the active pointer on focus loss or an app switch. WindowBounds supplies the window focus flag and dispatches both ViewGroup and ViewTreeObserver callbacks. The host suspends icon callbacks on background and advances the Kotlin driver to current monotonic time on resume. This follows the callback removal and enqueue behavior in the installed ReactAndroid NativeAnimatedModule.kt onHostPause and onHostResume. The full NativeAnimatedModule, Android system window manager, OS input dispatcher and display scheduler are absent. The Android widget sits in a mixed AppKit surface. Split input supports one stationary contact on this icon. Drag paths still use moveTouch batches.

[Before](../.local/matched/android-text-zevoro7t/before.png) · [Held](../.local/matched/android-text-zevoro7t/held.png) · [Returned and settled](../.local/matched/android-text-zevoro7t/settled.png) · [Fresh release](../.local/matched/android-text-zevoro7t/released.png) · [Callback trace](../.local/matched/android-text-zevoro7t/hold.json) · [Raw driver](../.local/matched/android-text-zevoro7t/raw.jsonl). Five switches preserved query and UTF-16 selection [6,2]. No frame samples arrived between clock pause and resume. All 12 observer changes matched window state with editor focus retained. Five switches, one explicit blur and one manual cancel produced seven terminations, zero clicks and zero app presses. A fresh release produced exactly one click and one app press. The first settled image matched before byte for byte.

M5 Pro, 48 GiB, macOS 27.2.1. Scripted wall time from write through parsed full semantic response. Warm apps, first gestures included. Acknowledgment measures through the host's accepted event as read by agent.py. No model, captures or post-action visual settling in the intervals. Repository verification ran concurrently. Sample sizes are too small to characterize tail latency.

| Action | n | Median ack ms | Median wall ms | Wall samples ms | Response bytes |
| --- | --- | --- | --- | --- | --- |
| Down to held | 8 | 2.667 | 3.706 | 6.575, 1.324, 3.794, 3.771, 4.208, 3.641, 0.907, 2.988 | 620–621 |
| Switch to Settings including cancellation | 5 | — | 24.827 | 26.756, 24.909, 24.030, 24.121, 24.827 | 819–820 |
| Return to Search with keyboard inset | 5 | — | 23.160 | 24.346, 23.346, 22.852, 23.160, 23.114 | 551 |
| Up to cleared | 1 | 9.430 | 16.202 | 16.202 | 493 |

[Drag regression](../.local/matched/android-drag-co4h941u/trace.json) and [stale text replay](../.local/matched/android-text-84ynr758/counter.json) also passed. Stock OS comparisons remain pending.

### Mounted Android text and selection callbacks

Run `PROBE_LAYOUTLIB=1 bash android-state/text.sh` with the isolated pair-local Run ready. Add `PROBE_REPLAY_OLD_TEXT=1` to inject stale commits. Same pinned Argo and Arena revisions and M5 Pro as above.

The Layoutlib JVM registers Arena's installed ReactTextInputTextWatcher directly on the Android Editable through EditText.addTextChangedListener. A preceding listener exposes the current selection to the RN binding and records the actual replacement range. The mounted EditText subclass compiles the installed ReactEditText.onSelectionChanged override, including its focus check and call to super. The installed ReactTextSelectionWatcher normalizes and deduplicates selections. The counter methods come from ReactEditText. The editor build hashes the resulting input files in .local/android-layout/watcher.jar.inputs.

Rust drains the events from that JVM and checks controlled update counts there. Only the non-Layoutlib lane reconstructs whole replacements in a separate process. Remaining adapters include the RN context, surface ID, state wrapper, writable maps, event dispatcher, scalar counter and selection properties. Programmatic range setup and controlled redraw suppress listener feedback. This covers one change per command and the associated selection events. It does not load the entire ReactEditText class, ReactTextInputManager, native Fabric mounting stack or a system keyboard.

The initial two-event limit failed when replacing two characters with é. Android moved the cursor to 3 before changing the text, then to 2 after changing it. The bridge now delivers all three callbacks in order, identifies a change anywhere in a batch for stale replay and acknowledges selection-only batches separately. [Native ranges](../.local/matched/android-text-jtdkh_n_/deltas.json) · [Fabric and JS order](../.local/matched/android-text-jtdkh_n_/trace.json) · [Selected emoji](../.local/matched/android-text-jtdkh_n_/before.png) · [After five switches](../.local/matched/android-text-jtdkh_n_/return.png). The two captures matched byte for byte.

[Normal driver rows](../.local/matched/android-text-jtdkh_n_/raw.jsonl) and [stale driver rows](../.local/matched/android-text-804ew5s3/raw.jsonl) each cover one scripted sequence with Search already open. Ack ends at the host accepted event read by agent.py. Wall time runs from JSONL write to parsed full semantic response. Each row is a different operation, n=1 per mode. No model or screenshot time. Repository verification overlapped the run.

| Edit in UTF-16 units | Ack ms | Wall ms | Response bytes | Wall ms with stale replay |
| --- | --- | --- | --- | --- |
| Initial insert, 9 units | 14.087 | 28.660 | 598 | 29.234 |
| Replace 2 with 1 at offset 1 | 0.950 | 8.684 | 601 | 14.689 |
| Replace 1 with 1 at offset 1 | 0.771 | 8.695 | 596 | 15.637 |
| Remove 8 | 0.811 | 10.269 | 496 | 25.335 |

All four [stale counts](../.local/matched/android-text-804ew5s3/counter.json) were rejected. [Keyboard](../.local/matched/android-ime-1ouhbs0p/trace.json), [held pointer](../.local/matched/android-text-8zzdx9u7/hold.json), [drag](../.local/matched/android-drag-1apw3m84/trace.json) and [non-Layoutlib regression](../.local/matched/android-text-lifmxsb_/trace.json) passed independently. No stock comparison is inferred.

### Persistent Android composition

Run `bash android-state/composition.sh` from tools/mobile-prototype with the existing isolated pair-local Run. Use `PROBE_REPLAY_OLD_TEXT=1 bash android-state/composition.sh` for the stale-update lane. Same Argo and Arena pins as the held-touch test.

With Arena Search mounted and focused, send these JSONL calls over the existing device.py pipe.

```jsonl
{"op":"imeState","app":"arena","target":"search"}
{"op":"setComposingText","app":"arena","target":"search","text":"ro","until":{"id":"search","value":"ro"}}
{"op":"setComposingText","app":"arena","target":"search","text":"rook"}
{"op":"finishComposingText","app":"arena","target":"search"}
{"op":"commitText","app":"arena","target":"search","text":"ie"}
```

The reply includes selection and composing as UTF-16 [start,length]. A null composing value means there is no active marked range. The optional at field guards the scene generation. Span-only changes can reuse a generation, so read composing directly. The runtime checks state again after settling, rejects input to a hidden or blurred editor, and uses Android's own Editable span and selection getters. A persistent InputConnection from the mounted editor handles composing, replacement and commit with cursor position 1. Explicit finish can remove the underline without a React commit. The bridge drains selection-only callbacks separately so the next character cannot inherit a queued selection. App switching and window blur finish composition and close the connection. Controlled replacements and the older edit command also end a composition. Input accepts nonempty printable text and limits the resulting field to 120 UTF-16 units.

[Marked](../.local/matched/android-text-qroy5_di/marked.png) · [Finished](../.local/matched/android-text-qroy5_di/finished.png) · [Committed](../.local/matched/android-text-qroy5_di/converted.png) · [Before blur](../.local/matched/android-text-qroy5_di/before-blur.png) · [After focus returns](../.local/matched/android-text-qroy5_di/returned.png). The first implementation left a [stale underline](../.local/matched/android-text-2p4950ys/returned.png) after Android removed the span. Refreshing the mounted field bitmap on focus loss fixed this. The final returned capture matched [an independent same-text commit](../.local/matched/android-text-qroy5_di/same-text.png) byte for byte.

[Driver rows](../.local/matched/android-text-qroy5_di/raw.jsonl) · [Native and JS events](../.local/matched/android-text-qroy5_di/composition.json) · [Stale-update run](../.local/matched/android-text-fatcn7sr/composition.json). Five ordered cycles on one preopened guest Search, M5 Pro, 48 GiB, macOS 27.2.1. The agent script supplied か, かな and 仮名 explicitly. Android handled the marked text and replacement. No prediction, transliteration engine, software keyboard UI, dictionary, OS IME service or stock-device behavior was tested. The renderer still combines Android field pixels with a Mac host.

Each row measures five calls from JSONL write to parsed full response, including native span readback. Ack ends at the host accepted event read in agent.py. Model time, captures and physical presentation are excluded. Local verification overlapped this run. The initial composition includes first use of the input connection and took 48.324 ms to ack. Five observations are insufficient for a tail estimate.

| Operation | Median ack ms | Median wall ms | Raw wall ms | Response bytes |
| --- | --- | --- | --- | --- |
| Compose ro | 1.259 | 9.147 | 63.303, 10.701, 9.147, 8.038, 7.984 | 599–600 |
| Extend to rook | 0.528 | 7.442 | 9.841, 9.459, 7.338, 7.442, 7.008 | 600–601 |
| Finish without changing text | 1.674 | 5.087 | 5.571, 5.500, 4.743, 5.087, 4.434 | 599–600 |
| Commit 仮名 | 0.457 | 8.003 | 8.073, 8.069, 7.091, 7.859, 8.003 | 615 |

[Held-touch switching](../.local/matched/android-text-s9z1r100/hold.json), [ordinary text with stale replay](../.local/matched/android-text-19p248k3/trace.json) and [keyboard regression](../.local/matched/android-ime-nd2kuww3/trace.json) passed separately.

### Android dispatch on the Arena navigation route

Run from tools/mobile-prototype with the same local guest and paired Settings pins.

```sh
bash android-state/navigation.sh
PROBE_NAV_REDUCED=1 bash android-state/navigation.sh
PROBE_LAYOUTLIB=1 PROBE_ANDROID_NAVIGATION=1 bash android-state/check.sh
```

The first two commands use the JSONL driver in benchmarks/android-navigation.py. The third also switches to paired Argo Settings using the isolated pair-local Run. The local Kotlin compile uses existing Gradle cache entries for AndroidX core 1.18.0 and annotations 1.8.1. No APK, Gradle app build or network is used.

The opt-in Arena lane mounts a flat Android FrameLayout containing the exposed responder rectangles from Yoga, their Fabric tags, enabled state, pointerEvents and hitSlop. A targeted tap sends the center, or optional pointPx in the 786 × 1520 viewport, to Android. The native dispatcher receives coordinates independently of the target requested by the driver. The installed JSTouchDispatcher, TouchTargetHelper, TouchEvent, TouchEventType and TouchEventCoalescingKeyHelper run against Android MotionEvent and View objects. The host validates the resulting tag, then relays the observed coordinates and timestamps through the RN C++ TouchEventEmitter, Fabric and Pressability to the guest handlers. The test checks page and local coordinates and timestamps for each forwarded event. An intentional tap on Search at [392,188] while targeting Menu returned tag 148 instead of 132. The host rejected that tap before forwarding it to the app. Two additional cancels caused zero presses.

The input root intercepts single-pointer down and up or cancel. It flattens the responder hierarchy and omits noninteractive descendants, nested clipping, scroll and gesture arbitration. The JS TouchableOpacity adapter on Menu and ProfileRow still uses the installed Pressability hook. A local Event base and synchronous dispatcher capture Kotlin TouchEvent before dispatchModern. Context is null for JSTouchDispatcher, so native Fabric active-touch marking is skipped. The test supplies a main-thread check, surface ID 1, overflow constants, assertion and logging bindings. Full Android UIManager and modern event transport are unsupported. Hardware Back uses the existing local DeviceEventManagerModule and BackHandler.android path. The screen stack and window remain the Mac compatibility path. The Android input code does not imply Android visual or lifecycle parity.

[Home](../.local/matched/android-navigation-ff6dwf6_/home.png) · [Profile](../.local/matched/android-navigation-ff6dwf6_/profile.png) · [Language and Region](../.local/matched/android-navigation-ff6dwf6_/language.png) · [Back](../.local/matched/android-navigation-ff6dwf6_/returned.png). All four PNGs matched byte for byte between motion modes. Each run verified six app presses, six Android Back events and 12 ordered stack lifecycle sequences. [Normal trace](../.local/matched/android-navigation-ff6dwf6_/trace.json) has 252 host transition samples, [reduced trace](../.local/matched/android-navigation-3n59z3t2/trace.json) has 12 immediate transitions. These are host samples, with no claim about device presentation. [Paired two-app check](../.local/matched/android-state-z7q9x6lb/samples.jsonl) and [composition regression](../.local/matched/android-text-jz5thcxi/composition.json) also passed.

M5 Pro, 48 GiB, macOS 27.2.1. Arena 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3, paired Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156. Three ordered cycles per mode with prebuilt host and separate fresh processes. First open to semantic Home took 1369.43 ms and 1249.21 ms respectively, one observation each. Reduced motion was applied after open through the private setting. Ack measures command write to accepted notification after input dispatch. Wall time includes the parsed settled semantic response. Model time, screenshot calls and separate inspections are excluded. Repository verification overlapped these runs.

| Step | Normal median ack / wall ms | Reduced median ack / wall ms |
| --- | --- | --- |
| Home to Profile | 2.593 / 352.165 | 1.639 / 13.625 |
| Profile to Language and Region | 1.545 / 349.090 | 0.398 / 8.613 |
| Back to Profile | 1.461 / 347.745 | 0.801 / 12.126 |
| Back to Home | 0.872 / 346.108 | 0.748 / 9.127 |

Sums of the four action calls per cycle were 1410.017, 1387.728 and 1394.361 ms with [normal motion](../.local/matched/android-navigation-ff6dwf6_/raw.jsonl) and 64.188, 42.858 and 44.249 ms with [reduced motion](../.local/matched/android-navigation-3n59z3t2/raw.jsonl). Responses ranged from 319 to 768 bytes. These are different transition policies on one prototype. Three samples do not characterize tail latency.

### Android text and node-driven navigation

Run the same navigation commands above. Arena 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3 supplies guest screen code, Android fonts and React Native CustomLineHeightSpan. Labels.kt creates Android TextViews in Layoutlib, measures for Yoga, draws with Android Canvas and asks each mounted view for AccessibilityNodeInfo. The host passes the resulting images to AppKit for composition. The last mounted set is reused only when both responder geometry and label specifications match. Each run mounted 15 batches and reused 25.

The JSONL accessibility request with target androidLabels returns the current frame and mounted labels. On [Profile](../.local/matched/android-navigation-m_c9_shz/profile.png), the [13 nodes](../.local/matched/android-navigation-m_c9_shz/profile-nodes.json) include Language & Region at [112,760,396,808]. The driver selects by text and sends the center [254,784] with the observed frame and expected row. Android targets the containing responder. The driver waits for LanguageRegionScreen and verifies the [five Android labels](../.local/matched/android-navigation-m_c9_shz/language-nodes.json) on the [destination](../.local/matched/android-navigation-m_c9_shz/language.png). Back restored [identical pixels](../.local/matched/android-navigation-m_c9_shz/returned.png) and identical node data. Tags last for a mount and change on re-entry.

M5 Pro, 48 GiB, macOS 27.2.1. One fresh process per mode with binaries cached. Open to initial tree took 1424.211 and 1401.541 ms respectively. The earlier [rebuild-inclusive open](../.local/matched/android-navigation-ci_cpmys/raw.jsonl) took 19382.426 ms. No OS boot. Three cycles per mode, medians in ms. Ack ends at host acceptance. Action ends at the parsed settled response. The full loop includes both Android node requests, local Python selection, JSONL logging between calls and the action. No screenshot or model time inside the loop.

| Mode | Row ack | Row action | Observe, tap, observe | Raw loop samples |
| --- | ---: | ---: | ---: | --- |
| [Normal](../.local/matched/android-navigation-m_c9_shz/raw.jsonl) | 0.431 | 344.519 | 349.892 | [351.455, 349.892, 347.521](../.local/matched/android-navigation-m_c9_shz/observe-tap-observe.jsonl) |
| [Reduced](../.local/matched/android-navigation-mu9mz08r/raw.jsonl) | 0.385 | 17.729 | 22.726 | [27.829, 22.726, 19.541](../.local/matched/android-navigation-mu9mz08r/observe-tap-observe.jsonl) |

Node responses ranged from 845 to 2143 bytes. All four settled captures matched across modes. The [normal trace](../.local/matched/android-navigation-m_c9_shz/trace.json) has 252 host transition samples across 12 transitions. The [reduced trace](../.local/matched/android-navigation-mu9mz08r/trace.json) has none. No display presentation or tail latency inference. [Paired switching](../.local/matched/android-state-vf379p0m/) with Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156 and [editor composition](../.local/matched/android-text-kulm3fxw/) passed separately.

Scope is the observed single-line styles and a flat Android projection. The adapter supplies style mapping, a fixed 2x viewport and window attachment. Full ReactTextView mounting, accessibility traversal, TalkBack, Android system windows, Android transitions and stock-device visual comparison remain open. Icons, chrome, backgrounds and the Home search placeholder remain on the Mac path.

### Android accessibility click on Arena Profile

From tools/mobile-prototype, run `PROBE_NAV_CLICK=1 bash android-state/navigation.sh`. Add `PROBE_NAV_REDUCED=1` for reduced motion. The same Arena revision, Mac and local guest state as the Android label run apply. With Profile mounted, the persistent API accepts these requests, replacing 7 with the frame returned by inspection.

```jsonl
{"app":"arena","op":"accessibility","target":"androidControls"}
{"app":"arena","op":"activate","target":"androidControls","label":"Language & Region","at":7,"until":{"id":"screen","value":"LanguageRegionScreen"}}
{"app":"arena","op":"accessibility","target":"androidLabels"}
```

The [control projection](../.local/matched/android-navigation-2k8sn3by/controls.json) exposes three mounted responders. The adapter projects accessible names from app labels or descendant text and mirrors the TouchableOpacity focusable rule. An unnamed Back icon remains unnamed. Activation requires a unique nonempty name, current frame and visible enabled clickable Android node. Missing names and stale frames were rejected. The Android View receives performAccessibilityAction(ACTION_CLICK), which invokes its listener. The listener constructs the installed React Native Kotlin ViewGroupClickEvent. The local EventDispatcher verifies the surface, event name and empty map. The Rust host forwards the confirmed view tag through a local bridge to Fabric topClick and the installed Pressability onClick. [Trace](../.local/matched/android-navigation-2k8sn3by/trace.json) shows one app press for each of tags 270, 548 and 826. No pointer input was used for these three row actions. Menu used touch, and Back used the Android event lane.

The listener, flat View projection, Event base, map, transport and TouchableOpacity adapter remain local bindings. ReactViewManager and TalkBack are absent. Arena still selects some iOS branches in platform.mjs. The following results apply only to this host. The normal touch, normal click and reduced click runs produced identical Home, Profile, [Language](../.local/matched/android-navigation-2k8sn3by/language.png) and returned Profile screenshots. The [Search escape regression](../.local/matched/escape-w8gnjo0t/) passed six cycles.

| Input and policy | Open ms | Ack ms | Settled ms | Full loop samples ms | Loop median ms |
| --- | ---: | ---: | ---: | --- | ---: |
| [Click](../.local/matched/android-navigation-2k8sn3by/raw.jsonl) | 1400.909 | 0.427 | 348.350 | [351.095, 348.208, 358.478](../.local/matched/android-navigation-2k8sn3by/observe-click-observe.jsonl) | 351.095 |
| [Click reduced](../.local/matched/android-navigation-bn4lo5tb/raw.jsonl) | 1403.931 | 0.369 | 15.149 | [28.102, 18.209, 18.613](../.local/matched/android-navigation-bn4lo5tb/observe-click-observe.jsonl) | 18.613 |
| [Touch](../.local/matched/android-navigation-x2ix7thh/raw.jsonl) | 1404.217 | 0.400 | 344.254 | [351.974, 348.671, 346.983](../.local/matched/android-navigation-x2ix7thh/observe-tap-observe.jsonl) | 348.671 |

One cached-build open per row. Ack and settled are medians over three successful row actions. Click reads control nodes, activates by name, waits for the destination and reads its text nodes. Touch reads text nodes and sends the label center. Action replies were 320–322 bytes. Scripted client only. No model time, OS boot, matched stock run or tail estimate.

### Arena Android activity and platform selection

This supersedes the mixed Platform.OS results above for the Android state lane. Arena 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3, Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156. Run from tools/mobile-prototype on the same Mac.

```sh
PROBE_NO_LOCALE_EXTRA=1 bash android-state/navigation.sh
PROBE_NAV_CLICK=1 bash android-state/navigation.sh
bash android-state/navigation.sh
PROBE_LAYOUTLIB=1 PROBE_ANDROID_NAVIGATION=1 bash android-state/check.sh
bash android-state/composition.sh
```

The JVM compiler takes android/app/src/main/java/com/arenaclub/mobile/MainActivity.kt directly from Arena. SHA-256 a71af4ad22ff7890901486b8605bae21b61349f8762758e9903f06356315e15f. The SDK android.jar supplies compile-time Build declarations. At runtime the Layoutlib JVM creates the Activity subclass, sets an Android Intent and calls the app's getMainComponentName, createReactActivityDelegate and getLaunchOptions. This uses Android Intent and Bundle implementations. The Rust host forwards the delegate result to the Node process at launch. The entry point checks AppRegistry registration against the activity component and supplies the returned props to the root. Arena index.js calls its real Android FlagOverridesService handler.

Arena now loads its RN 0.86 Platform.android.js and ReactNativeVersion.js via the local Babel build. The constants adapter uses the installed API 36 build.prop (Android 16), normal UI mode and isTesting false. The helper adapter derives isIOS and isAndroid from that Platform. The source resolver uses Android and native variants in the Android lane, including React Navigation's native stack. This remains an allowlisted app loader with offline services and in-memory flag storage.

With Android selected and the previous iOS Settings transport, [the request timed out](../.local/matched/android-navigation-f_d18x5k/raw.jsonl) after 8008 ms. Profile had no locale row. The first negative control also exposed an incorrect screen name inferred from a Back button. Host detection now uses mounted profile-versionText and localeOption identifiers and the test verifies Arena's own navigation state events.

* [No extra](../.local/matched/android-launch-sx4caf35/without-extra.png) and [trace](../.local/matched/android-launch-sx4caf35/trace.json). A deliberately unknown extra was discarded and getLaunchOptions returned null. Profile opened without Language & Region and Back returned Home.
* [Flagged Profile](../.local/matched/android-navigation-bibib5pq/profile.png), [destination](../.local/matched/android-navigation-bibib5pq/language.png), [Back](../.local/matched/android-navigation-bibib5pq/returned.png) and [trace](../.local/matched/android-navigation-bibib5pq/trace.json). The isolated launcher provided a base64 flagOverrides intent string for tolgee-localization. Only that extra survived. The app rendered the row. Three complete navigation sequences matched the app's own callbacks.
* [Two-app switching](../.local/matched/android-state-fmowf1z7/samples.jsonl) and [composition](../.local/matched/android-text-s4aq9of1/) passed.

Same M5 Pro host and wall-time definitions as above, local scripted driver, normal motion. One cached-build open per process and three successful row actions each. [Click](../.local/matched/android-navigation-9mgyoip1/raw.jsonl) open 1673.019 ms, median acceptance 0.483 ms, settled 347.270 ms, [full loop](../.local/matched/android-navigation-9mgyoip1/observe-click-observe.jsonl) 354.335, 349.813, 352.252 ms. [Touch](../.local/matched/android-navigation-6yp5tdgj/raw.jsonl) open 1762.182 ms, median acceptance 0.449 ms, settled 348.041 ms, [full loop](../.local/matched/android-navigation-6yp5tdgj/observe-tap-observe.jsonl) 355.390, 349.528, 354.448 ms. All four PNGs matched between drivers. No OS boot, model invocation or stock timing.

The local ReactActivity superclass extends Layoutlib Activity. The delegate base, Fabric switch, resource symbol and BuildConfig.DEBUG=false are bindings. Splash and attribution calls explicitly fail. No onCreate, ActivityThread, task manager, native activity window, Android system services, permission callback, device identity or hardware proof. The stack remains the Mac compatibility implementation. No APK was built or retrieved.

### Activity window, focus and native drawables

Run the Android navigation, accessibility, switching and composition commands in the preceding section. Arena and Argo revisions and Mac hardware are unchanged. The Android state lane now boots Layoutlib before the app root. The launch script compiles local JVM inputs before starting the agent deadline. Compiling those inputs inside the first action previously caused a [timeout](../.local/matched/android-navigation-cy_b2oo0/raw.jsonl).

ArenaWindow creates a framework PhoneWindow using the Layoutlib context and installs it in MainActivity's inherited mWindow field by reflection. The host supplies the callback and no-title feature, calls Activity.setContentView and attaches the inflated DecorView using Layoutlib AttachInfo_Accessor. BridgeInflater and the SDK attrs.xml enum table are essential. Without them PhoneWindow reported “LayoutInflater not found” and then inflated zero-size content. Window content now measures 786 × 1520 px at (0,0). The host drives layout and focus. Activity, DecorView, ViewTreeObserver and attached child focus are checked. Layoutlib already calls dispatchWindowFocusChanged in setHasWindowFocus, so a redundant manual dispatch was removed.

The [paired switching trace](../.local/matched/android-state-pm2_u_3v/arena.json) has ten matching Activity and ViewTreeObserver notifications including initial focus, the explicit blur/focus pair and switches. All 19 mounted children were checked on every subsequent focus change. [Argo trace](../.local/matched/android-state-pm2_u_3v/argo.json) and [timings](../.local/matched/android-state-pm2_u_3v/samples.jsonl) cover the companion Settings flow. The [composition test](../.local/matched/android-text-4r74izly/) passed separately.

Navigation MotionEvents now enter DecorView, pass through Activity.dispatchTouchEvent and Android window hit testing, then reach the existing Kotlin RN dispatcher. The [trace](../.local/matched/android-navigation-dskrzyo0/trace.json) checks down, up and cancel actions, RN targeting and app callbacks. The flat projection mounts Android Views carrying the installed RN BackgroundDrawable and BorderDrawable, Spacing, radius, inset, color and Yoga value implementations. Decorations.kt binds uniform solid edges, fixed xhdpi and LTR. The local bridge maps app colors to ARGB and uses LayerDrawable for composition. Unsupported RTL swapping raises an error. An NSCache with a 32 MiB cost limit and 128-entry limit retains static layer pixels by size and appearance across tags. The Android tree still mounts with current tags and bounds. Cached and uncached runs matched byte for byte at all four checkpoints on both capture paths.

To inspect only the framework window, request `{"app":"arena","op":"screenshot","source":"androidWindow"}` after settling. This captures DecorView.draw to an Android bitmap. It bypasses the Mac display composition and pixel cache.

| State | Android framework only | Mac composite |
| --- | --- | --- |
| Home | [Window](../.local/matched/android-navigation-dskrzyo0/home-window.png) | [Host](../.local/matched/android-navigation-dskrzyo0/home.png) |
| Profile | [Window](../.local/matched/android-navigation-dskrzyo0/profile-window.png) | [Host](../.local/matched/android-navigation-dskrzyo0/profile.png) |
| Language and Region | [Window](../.local/matched/android-navigation-dskrzyo0/language-window.png) | [Host](../.local/matched/android-navigation-dskrzyo0/language.png) |
| Back | [Window](../.local/matched/android-navigation-dskrzyo0/returned-window.png) | [Host](../.local/matched/android-navigation-dskrzyo0/returned.png) |

The Android-only capture visibly lacks SVG icons including the selection checkmark, and Home lacks placeholder text. The editor uses a separate root. The host supplies visibility, input and timing. No ActivityThread, complete onCreate, system WindowManager, real display presentation, Android-native transitions, full view hierarchy or OS parity is established.

Normal motion, same local scripted Profile action and metric definitions as above. One open per run with binaries built, three actions per method, no model or stock OS phase. Captures were outside the timed interaction.

| Driver | Open ms | Median ack ms | Median settled ms | Observe through next observation ms |
| --- | ---: | ---: | ---: | --- |
| [Touch before cache](../.local/matched/android-navigation-_jdwam9k/raw.jsonl) | 1850.722 | 0.435 | 407.772 | [439.485, 435.871, 427.505](../.local/matched/android-navigation-_jdwam9k/observe-tap-observe.jsonl) |
| [Touch](../.local/matched/android-navigation-dskrzyo0/raw.jsonl) | 1797.847 | 0.437 | 354.006 | [362.526, 382.340, 367.124](../.local/matched/android-navigation-dskrzyo0/observe-tap-observe.jsonl) |
| [Accessibility](../.local/matched/android-navigation-9g1wl78k/raw.jsonl) | 1760.978 | 0.448 | 355.177 | [380.488, 366.866, 353.429](../.local/matched/android-navigation-9g1wl78k/observe-click-observe.jsonl) |

Window PNG capture calls on the final touch run took 20.345, 21.941, 19.728 and 21.143 ms. Small sequential samples cannot establish a general speedup or tail distribution.

### Arena Android icons, bundled image and Search hint

This run supersedes the missing vector and hint observations in the preceding section. The workload remains guest Arena 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3 with paired Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156 for switching. Run from tools/mobile-prototype.

```sh
bash android-state/navigation.sh
PROBE_NAV_CLICK=1 bash android-state/navigation.sh
PROBE_LAYOUTLIB=1 PROBE_ANDROID_NAVIGATION=1 bash android-state/check.sh
PROBE_ANDROID_NAVIGATION=1 bash android-state/composition.sh
python3 benchmarks/android-window-compare.py .local/matched/android-navigation-{44ky6co2,lu9t1yzq}
```

The last command compares the two recorded runs. For fresh captures use the two output directories printed by the first two commands.

| Screen | Earlier Android capture | Android DecorView now | Mac composite now |
| --- | --- | --- | --- |
| Home | [Before](../.local/matched/android-navigation-dskrzyo0/home-window.png) | [Home](../.local/matched/android-navigation-44ky6co2/home-window.png) | [Home](../.local/matched/android-navigation-44ky6co2/home.png) |
| Profile | [Before](../.local/matched/android-navigation-dskrzyo0/profile-window.png) | [Profile](../.local/matched/android-navigation-44ky6co2/profile-window.png) | [Profile](../.local/matched/android-navigation-44ky6co2/profile.png) |
| Language and Region | [Before](../.local/matched/android-navigation-dskrzyo0/language-window.png) | [Locale](../.local/matched/android-navigation-44ky6co2/language-window.png) | [Locale](../.local/matched/android-navigation-44ky6co2/language.png) |
| Back | [Before](../.local/matched/android-navigation-dskrzyo0/returned-window.png) | [Returned](../.local/matched/android-navigation-44ky6co2/returned-window.png) | [Returned](../.local/matched/android-navigation-44ky6co2/returned.png) |

* Arena supplies the icon components, inline XML and selected-state checkmark. Installed react-native-svg 15.15.5 supplies SvgXml, SvgAst, parsing, PathView, PathParser, CircleView, RectView, SVGLength, RNSVGMarkerPosition and ViewBox. See [events](../.local/matched/android-navigation-44ky6co2/trace.json). The host supplies XML tag bindings, the geometry-only RenderableView base, numeric bridge, Android Canvas paint and a restricted group clip with one translated rectangle. Shape constructors receive no ReactContext. The real geometry methods execute with unit scale and ViewBox transforms to pixels. Full native SvgView, arbitrary transforms, animation, external sources, gradients, filters and native SVG accessibility are absent. The separate Search clear button retains its existing editor-specific renderer.
* The real HomeHeader requests the bundled 256 × 257 PNG with cover sizing. React Native ImageResizeMode uses Fresco ui-core 3.6.0 from the local Gradle cache to compute an Android ImageView matrix for 128 × 128 px. BitmapFactory.decodeFile failed on Layoutlib's null Os.fstat result. The host reads only bundled PNGs under the app image directory and uses BitmapFactory.decodeByteArray. The full Fresco image pipeline and networking are absent.
* A disabled Android EditText renders the app's Search hint with its font, color, dimensions and alignment. Its [accessibility node](../.local/matched/android-navigation-44ky6co2/home-nodes.json) reports visible, showingHint, disabled and unfocused. The active Search editor still has its own root.

Touch and accessibility produced byte-identical PNGs on each path for all four states. The [sRGB comparison](../.local/matched/android-navigation-44ky6co2/srgb-comparison.json) converts a temporary copy of the Mac Display P3 output with ColorSync before decoding both images with ffmpeg. Of 1,194,720 pixels, Home differed at 3,215, Profile at 7,943 and the destination at 2,449. Maximum absolute channel deltas were 30, 16 and 8 out of 255. These are two paths sharing one host's layer data. This comparison cannot establish stock Android parity.

M5 Pro, 48 GiB, macOS 27.2.1, normal motion, scripted local JSONL, one fresh process per driver with cached builds. Three successful Profile row actions per driver, 321-byte settled replies. No screenshots or model time inside the loop.

| Input | Open ms | Median ack ms | Median settled ms | Observe through next observation ms |
| --- | ---: | ---: | ---: | --- |
| [Touch](../.local/matched/android-navigation-44ky6co2/raw.jsonl) | 1748.103 | 0.416 | 357.493 | [372.196, 371.090, 364.051](../.local/matched/android-navigation-44ky6co2/observe-tap-observe.jsonl) |
| [Accessibility](../.local/matched/android-navigation-lu9t1yzq/raw.jsonl) | 1868.152 | 0.390 | 353.744 | [354.346, 384.678, 365.914](../.local/matched/android-navigation-lu9t1yzq/observe-click-observe.jsonl) |

[Paired switching](../.local/matched/android-state-ac4dh38d/samples.jsonl) passed. Combining navigation with composition exposed a [stale foreground stamp](../.local/matched/android-text-0iv3xe42/raw.jsonl). An editor commit arrived while Arena was hidden. The switcher now retains an existing process after failed resume. The agent reissues only an unaccepted visibility request rejected for a stale frame after observing a newer frame and rechecking scene state and transition status within the deadline. It does not replay input. The [first pass](../.local/matched/android-text-j4gtgkbd/composition.json) observed the frame 56 to 57 retry and retained the Search text. The [second pass](../.local/matched/android-text-3truhydd/composition.json) required no retry. Both passed the composition and focus checks.

### Search in a second Android window

From tools/mobile-prototype with the private pairing Run ready, run these sequentially.

```sh
bash android-state/dialog.sh
PROBE_ANDROID_NAVIGATION=1 PROBE_LAYOUTLIB=1 PROBE_REPLAY_OLD_TEXT=0 bash android-state/composition.sh
PROBE_ANDROID_NAVIGATION=1 PROBE_LAYOUTLIB=1 PROBE_REPLAY_OLD_TEXT=0 bash android-state/text.sh
```

With navigation enabled this supersedes the separate active editor root above. The Layoutlib host attaches a fullscreen android.app.Dialog DecorView when Arena's Search editor mounts. Its Navigation, EditText and icon share one window. The underlying Activity loses focus, keeps its views, then regains focus on detach. The host checks the window callback, content bounds, attachment and focus. Touch enters the DecorView. Field-targeted input checks Android's visible field bounds first. This fixed a false success one pixel outside the editor. [Selection and touch run](../.local/matched/android-text-s0rq3yo6/raw.jsonl).

The host extracts Arena's installed ReactModalHostView key listener and close action, ReactModalHostManager listener and compiles RequestCloseEvent. It supplies an Activity reference, event sink, tag from the mounted JS modal and surface ID 1. Dialog.dispatchKeyEvent delivers BACK ACTION_UP. Dispatching ACTION_DOWN reached TextView.doKeyDown then failed at KeyCharacterMap.load with `UnavailableException: Could not load key character map for device -1`. The test omits key-down. First Back hides the host IME inset. Second Back reaches Modal.js once and leaves Search open because the app supplies no close listener. The backdrop dismisses it. No fallback close.

This is a scoped host projection. It manually attaches the decor and transfers focus, without Dialog.show, AndroidX predictive Back, system tokens, WindowManager service, TalkBack, system keyboard or a device compositor. The dialog includes the app projection of the dimmed background. The OS does not composite two independent surfaces here. The Android window capture omits any keyboard surface. It draws the top DecorView directly. The default screenshot still uses the Mac path.

[Typed](../.local/matched/android-text-q8ye5d1h/typed.png), [after Back](../.local/matched/android-text-q8ye5d1h/after-back.png), [Home](../.local/matched/android-text-q8ye5d1h/activity.png), [window and Fabric events](../.local/matched/android-text-q8ye5d1h/dialog.json), [raw requests](../.local/matched/android-text-q8ye5d1h/raw.jsonl). Five distinct modal tags, five paired Settings visits, five exact focus sequences and five request-close events. [Composition](../.local/matched/android-text-der40p9h/composition.json) also checks that [marked text](../.local/matched/android-text-der40p9h/marked-window.png) changes on [commit](../.local/matched/android-text-der40p9h/finished-window.png) and the same final value renders identically after blur or explicit commit. Earlier runs rejected stale frames before [Back](../.local/matched/android-text-8fq3bq4c/raw.jsonl) and [type](../.local/matched/android-text-h5x5aubs/raw.jsonl). The driver now reads keyboard state after inset changes before issuing those actions.

Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156 and Arena 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3. M5 Pro, 48 GiB, macOS 27.2.1. Scripted persistent local JSONL, cached builds, concurrent repository verification. Initial open to semantic reply was 599.036 ms for paired Argo and 2144.975 ms for Arena including switching away from Argo. One sample each. No OS boot, model dispatch or stock comparison. Warm wall times include IPC through the parsed full semantic reply. Observe through type starts before inspect and ends at the type reply containing the requested value. It includes driver bookkeeping between calls. No screenshot in that interval.

| Operation | Samples in ms | Median ms |
| --- | --- | ---: |
| Open Search to focus and inset | 273.571, 368.643, 203.864, 201.317, 213.848 | 213.848 |
| Inspect through type rookie plus digit | 19.915, 9.327, 10.078, 8.392, 7.355 | 9.327 |
| Back to hidden inset | 22.367, 22.110, 68.774, 22.006, 15.624 | 22.110 |
| Back to unchanged modal reply | 1.684, 0.541, 0.803, 0.511, 0.493 | 0.541 |
| Backdrop to Home | 8.252, 6.753, 8.797, 5.578, 5.309 | 6.753 |

Median type reply 566 bytes. Ten inspect calls had a median of 0.095 ms. With five cycles nearest-rank p95 equals the maximum and offers little evidence about tail latency. No claim of mobile parity.

### Registered keyboard and complete Back events

This supersedes the earlier key-up limitation. From tools/mobile-prototype run `PROBE_KEYS=1 bash android-state/dialog.sh` with the isolated pairing Run ready. The script writes raw.jsonl, dialog.json, latency.json and three Android window captures to the printed private directory.

Layoutlib already loads Generic.kcm. The two-argument KeyEvent constructor addressed virtual device −1, absent from this JVM. The host now selects the single enabled alphabetic InputDevice registered by Layoutlib (ID 1 here) and loads its KeyCharacterMap. No physical keyboard is accessed. Printable key codes come from getEvents, checked against the map. The host stamps each down/up pair with the keyboard ID, source and Android uptime. Android Dialog.dispatchKeyEvent sends the press through the installed RN listener and the focused EditText. Printable down is handled. The RN listener forwards printable up to Activity.onKeyUp, which returns false. The host attaches Layoutlib's Context to the minimal ReactActivity base for this call, fixing a missing mBase. Both Back phases return true and only up emits topRequestClose. The Activity remains manually hosted without an OS task.

One persistent request after observing the current frame (replace 12 with that frame) looks like this.

```json
{"app":"arena","op":"keyPress","target":"search","text":"r","at":12,"until":{"id":"search","value":"r"},"full":true}
```

Supported keys are single lowercase ASCII letters, digits, ArrowLeft, ArrowRight and Backspace in focused Arena Search. The editing protocol shares pre/post selection reads with IME commands. Only the key event mutates the field in keyPress. For deletion, Android supplies the new UTF-16 caret and the driver checks the JS text against the corresponding removed range. Composition uses InputConnection separately. There is no general modifier, shortcut, IME-window or system keyboard implementation.

Two passing runs on the same Mac and pinned revisions as above. Each used five distinct dialogs, 65 editing key pairs, five Back pairs after inset dismissal, and five round trips to paired Settings. The tests verify arrow selection, replacement, single-character and emoji deletion against Android accessibility, retained text and focus, and rejection of invalid, stale, background, unfocused and composing input. An earlier longer trace evicted the initial Activity callback from the bounded log. The keys test now retains 16,384 lines and checks the full sequence. [Original dialog regression](../.local/matched/android-text-frmr922f/dialog.json) and [composition regression](../.local/matched/android-text-5iopofia/composition.json) passed.

| Wall time in ms | [Run 1](../.local/matched/android-text-3albnrm9/latency.json) | [Run 2](../.local/matched/android-text-3ulputr5/latency.json) |
| --- | ---: | ---: |
| First paired Settings open | 595.698 | 614.738 |
| First Arena open from Settings | 1886.595 | 2070.097 |
| Inspect through single printable key, median / p95 | 22.392 / 41.208 | 22.564 / 40.230 |
| Seven inspect and key pairs, median | 176.383 | 165.466 |
| Dialog Back to unchanged app state, median | 0.637 | 0.574 |
| Resume Settings / Arena, medians | 19.665 / 58.689 | 20.132 / 58.103 |

Each launch is one fresh process sample with cached builds. Each typing interval includes local inspection, driver bookkeeping, JSONL IPC and a full updated semantic reply, median 599 bytes. There are 35 printable observations per run, nested in five seven-key queries. Nearest-rank p95 is the second slowest observation and sensitive to scheduling. Other medians use five samples. Concurrent repository verification during run 2. No model, screenshot, physical presentation or stock emulator time in these intervals. See [raw requests](../.local/matched/android-text-3ulputr5/raw.jsonl), [key and focus trace](../.local/matched/android-text-3ulputr5/dialog.json) and [Android capture](../.local/matched/android-text-3ulputr5/typed.png).

### Activity Back through Android and the installed RN module

Run sequentially from tools/mobile-prototype. The paired checks use the private pairing Run.

```sh
bash android-state/navigation.sh
PROBE_NAV_CLICK=1 bash android-state/navigation.sh
PROBE_ANDROID_NAVIGATION=1 PROBE_LAYOUTLIB=1 bash android-state/check.sh
PROBE_KEYS=1 bash android-state/dialog.sh
```

On Arena with Android navigation enabled, hardwareBack outside Search now enters DecorView.dispatchKeyEvent with an Android keyboard down/up pair. Activity tracks the press. A cancelled up is observed with isTracking and isCanceled and emits nothing. To test it, send hardwareBack with the current frame in at and cancel set to true, omitting until. A normal release reaches the [extracted methods](activity/back-source.py) from ReactActivity, ReactActivityDelegate, ReactDelegate and ReactHostImpl. The same launch delegate is retained. The full installed DeviceEventManagerModule in the same Layoutlib JVM emits its own event and timestamp. Rust forwards that timestamp to the JS BackHandler. The test checks equality and one event per release, none on cancellation.

The host compiles the installed method bodies with small host classes. It selects the bridgeless branch, supplies a single module lookup, focus-based React context, UI-thread queue, spec, map and event sink. There is no general ReactHost, AndroidX task dispatcher or predictive gesture. Layoutlib renames android.os.Build. [The bridge](activity/Build.java) forwards SDK_INT and three version constants from its renamed class. The SDK 36 path now reaches the unmodified Arena MainActivity.invokeDefaultOnBackPressed through DeviceEventManagerModule when JS declines root Back. The ReactActivity base records the request and stops there. No task finishes or moves to background. The independent Argo guest still uses its separate Android state module. Neither guest has a stock OS task manager.

[Touch trace](../.local/matched/android-navigation-gl_quqml/trace.json) and [accessibility trace](../.local/matched/android-navigation-37bhkuy0/trace.json) each show three cancelled keys and six completed keys. In each three-cycle run the navigation states and lifecycle callbacks matched, with no additional transition on cancellation. [Language & Region](../.local/matched/android-navigation-gl_quqml/language-window.png), [returned Profile](../.local/matched/android-navigation-gl_quqml/returned-window.png), initial Profile and Home Android window PNGs were byte-identical across drivers. These are settled Android views in a host with a hybrid stack animation, without a stock baseline. [Paired test](../.local/matched/android-state-my9_k32n/arena.json) shows seven module timestamps and one unsupported task request. [Search regression](../.local/matched/android-text-4b2g8sa_/dialog.json) retained its separate dialog key handling.

Same pinned revisions and M5 Pro as above. Normal motion, cached builds, concurrent verification, persistent scripted JSONL. Each cell is the median of three wall times in milliseconds from command write through Rust acceptance / through the parsed destination reply. Ack timestamps follow native dispatch and the JS pipe write. No model, screenshot or physical presentation time. Both drivers used Activity Back after reaching the destination.

| Entry path | Cancel in Language & Region | Return to Profile | Return to Home |
| --- | ---: | ---: | ---: |
| [Touch](../.local/matched/android-navigation-gl_quqml/raw.jsonl) | 0.273 / 0.352 | 0.234 / 345.257 | 3.706 / 343.839 |
| [Accessibility](../.local/matched/android-navigation-37bhkuy0/raw.jsonl) | 0.254 / 0.336 | 0.230 / 346.787 | 7.908 / 352.191 |

### Returning from Arena to a retained task

This extends the earlier default Back boundary. Run `bash android-state/tasks.sh` from tools/mobile-prototype with the isolated paired Run ready. [Script](../android-state/tasks.py) and [raw JSONL](../.local/matched/android-tasks-79fizvk5/raw.jsonl).

On a JS-declined Back the unmodified Arena MainActivity method calls the installed ReactActivity.invokeDefaultOnBackPressed body. The host supplies a checked enable/disable flag for its RN callback. The method calls Android Activity.onBackPressed with an attached framework FragmentController. Android first checks for a fragment to pop and then calls ActivityClient.onBackPressed. The [local service](ArenaWindow.java) registers inside the Layoutlib JVM. It checks the Activity token, focus, SDK, root and MAIN/LAUNCHER flags and requests Activity.moveTaskToBack(false). Unknown service calls fail. No OS task, Binder transaction or paired device is involved.

For this case Rust emits moveTaskToBack. The [device driver](../device.py) pauses the current task and returns the prior retained window in nextWindow, including its app, frame and semantic tree. The outer reply identifies the original app. active identifies the foreground app. handled=false means the JS handler declined the key. defaultInvoked and moveTaskToBack distinguish the resulting native action. Explicit Home clears return history while keeping processes alive. A closed previous guest is never relaunched. With no task above Home, active and nextWindow are null. Home has no launcher surface.

[Activity trace](../.local/matched/android-tasks-79fizvk5/arena.json) shows one launch, seven returns to the background, and seven resume → focus → blur → pause sequences. The host invokes Android Activity.onResume/onPause on the mounted Arena MainActivity and checks the callbacks dispatched through Application.ActivityLifecycleCallbacks. [Dialog trace](../.local/matched/android-text-jsoobb9c/dialog.json) separates window-only focus changes from five task switches. [Paired regression](../.local/matched/android-state-_r10it5s/arena.json) covers nested route Back and root return. Android logs a missing VoiceInteractionManagerService during pause. No voice service is supplied.

This remains one launcher Activity in the Arena JVM and two retained guest processes. The host sets the framework token, component, Application and fragment attachment. It has no general ActivityThread, full creation/start/stop/destruction sequence, AndroidX callback dispatcher, process death restoration, arbitrary task affinity or OS launcher. The RN AppState observer uses the existing separate lifecycle bridge. Argo has no matching Android Activity host in this test. Its [Composer capture](../.local/matched/android-tasks-79fizvk5/returned.png) uses the Mac rendering path. [Arena Home](../.local/matched/android-tasks-79fizvk5/arena.png) uses Android DecorView.draw and the offline guest has no live feed. Each PNG matched its own pre-switch capture byte for byte.

Same pinned revisions and M5 Pro as above. Concurrent repository verification. Five warm Arena Home → paired Argo Settings / Composer returns, with the first after a cancelled key. Local driver starts the timer before writing inspect and ends after parsing the Back reply containing the full foreground tree. Raw ms were 10.993, 11.762, 10.420, 9.989 and 11.201. Median 10.993 ms. The Back command alone took 0.282 ms median to Rust acceptance and 10.842 ms to the complete 1,065-byte reply. The separate verification read and screenshots are outside the interval. This measures semantic readiness, without model time, display presentation or stock controls. Five samples are too few for a meaningful tail estimate.

### Argo's generated Activity, creation and splash

Run `PROBE_REPLAY_OLD_TEXT=0 bash android-state/argo.sh` from tools/mobile-prototype with the isolated paired Run ready. This is the retained-task test above with Argo's own Android Activity in a Layoutlib JVM beside Arena's.

- Source. [generate.sh](argo/generate.sh) runs the installed Expo prebuild offline on the pinned development config and keeps only MainActivity.kt. No Gradle build, APK, dependency install or emulator.
- Creation. [ArgoHost](argo/ArgoHost.java) calls the generated onCreate, which runs the installed Expo SplashScreenManager and AndroidX core-splashscreen classes from the local Gradle cache. The test checks that Expo blocks pre-draw after creation, then releases it after the host reports app content.
- Registration. The Activity asks for `main`. Argo's index.js runs through Expo's registerRootComponent source, and the host fails if the names disagree.
- Font scale. The generated configuration callback reaches Argo's font-scale-watch.native.ts and React Native's Dimensions. Values 1, 1.5, 1.5, 2, 1 gave 0, 1, 0, 1, 1 changes. This proves event delivery. No text was drawn at the new size.
- Back. Nested and root Back, and cancellation, use the same path as Arena. Root Back on Argo moves its task to the background.

Host substitutes: an empty ActivityThread instance and a minimal ActivityInfo set by reflection, the CONTENT_APPEARED marker (sent by Rust on the first mounted frame, not by React Native's surface), a fixed 400 ms splash duration, a local ID for the postSplashScreenTheme attribute with no application theme value, and bindings for the delegate base and wrapper. onCreate is called directly. There is no start, stop or destroy, saved state, splash drawing or exit animation.

Argo's Android window has no React Native views. Its [Settings](../.local/matched/android-tasks-d7pi4np8/settings.png) and [Composer](../.local/matched/android-tasks-d7pi4np8/composer.png) captures still come from the Mac renderer, so they are not evidence of Android appearance. The Compose section below draws Argo's field groups with Android's own toolkit instead.

Five warm Arena Home → Argo Composer returns in [the final run](../.local/matched/android-tasks-d7pi4np8/raw.jsonl) had a median of 9.56 ms from inspection to the parsed semantic tree (range 8.24 to 15.37) and 0.38 ms to Rust acceptance. Same scope as the table above: no model, display or stock-device time. See the [Argo trace](../.local/matched/android-tasks-d7pi4np8/argo.json).

### Argo's Android field components in Jetpack Compose

Run `bash android-state/compose.sh` for the Compose peer alone, and `bash android-state/argo-compose.sh` with the isolated paired Run ready for Argo through the device protocol. `PROBE_COMPOSE=1` selects this path; without it every earlier test is unchanged.

- App code as written. The kit's Android files run from the pinned tree: field-group.android.tsx, field-group-section.android.tsx, field-row-list-item.android.tsx, field-toggle.android.tsx, field-link.android.tsx, the picker row and host.android.tsx, under the real SettingsListScreen and ComposerDetailScreen. [kit.mjs](argo/kit/kit.mjs) does Metro's job of choosing `.android` and `.native` files and resolving the kit's import map.
- Expo UI as installed. Its Jetpack Compose JavaScript (Host, LazyColumn, ListItem, Text, Switch, Icon, modifiers) runs unchanged. [Tree.kt](compose/Tree.kt) mounts the React tree as the Kotlin views in Expo UI's prebuilt AAR (58.0.22), created and given props by ExpoUIModule's own definition, on Jetpack Compose ui 1.12.1 and material3 1.5.0-beta01 in a Layoutlib window. Every jar comes from the local Gradle cache; [libs.py](compose/libs.py) names any that is missing.
- Colours. Uniwind itself resolves Argo's tokens: see the section on Uniwind below. An earlier parser of the theme file is gone. The kit's Host turns them into Material overrides, and Expo UI's own palette code in the peer answers getMaterialColors for the seed.
- Touch. The agent reads Compose's merged semantics (label, value, role, state, pixel bounds), so a row is found the way TalkBack finds it. A tap is a MotionEvent pair in the Compose window. Expo's toggleable or clickable modifier answers, the event reaches Argo's handler as a Fabric direct event, React stores the value and Compose redraws.

The [paired run](../.local/matched/android-argo-compose-eamxekw4/logs.json) opens [Settings](../.local/matched/android-argo-compose-eamxekw4/settings.png), pushes [Composer](../.local/matched/android-argo-compose-eamxekw4/composer.png), [turns Follow-up suggestions over](../.local/matched/android-argo-compose-eamxekw4/toggled.png) with one touch and back with another, and returns with Back. It checks that the restored and returned captures are byte-identical to the first ones and that the semantic tree is unchanged.

| Step | Wall ms |
| --- | ---: |
| Launch through paired Settings in Compose, two JVMs | 4789.86 |
| Push Composer through the mounted switch | 499.54 |
| Touch the row through the changed switch state | 73.43 |
| Back to Settings | 441.10 |
| Peer alone: boot and first palette / first mount / touch / update | 1947 / 727.16 / 41.38 / 47.69 |

One run each on the same M5 Pro, local driver time through the parsed reply, with other Checkouts building. No device, emulator or stock baseline, so none of this is a comparison.

Host substitutes: an AppContext allocated without its constructor, no JSI or ReactContext, Expo's ViewEvent replaced by a queue, generated R classes without the libraries' resources, android.os.Build extended over Layoutlib's, a virtual 60 Hz frame clock that lays out and draws each frame, Metro's platform resolution, React Native's Platform, StyleSheet, Dimensions and processColor, and a palette cache in .local.

Limits. The Compose content is a second Layoutlib JVM beside Argo's Activity, not a view inside its window. The Host is given the whole 393 × 760 window instead of the place Yoga would give it, and the Mac window draws its frame under the title. The page behind the cards is the window's white, not the Screen's own colour. Icons now draw; see the section on icons, the picker dialog and dark scheme below. Packages with no peer (expo-router inside the kit, Reanimated, Skia, SVG, gesture handler, safe area, keyboard controller, haptics) stop the run if rendered code calls them. Not tried: the picker dialog, scrolling, text fields, dark scheme, a changed font scale, drags and long presses.

### Retained Compose across two apps, 17 December

From tools/mobile-prototype, with the isolated paired Server Run ready, run
`bash android-state/argo-compose.sh`. The script prepares both local hosts before timing.
Argo uses 1dd85ba48ed250626aad988ad9d94e4f1f8be156 and Arena uses 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3.
The Arena snapshot includes MainActivity, the JS entry, app sources and Android font assets.
The local node_modules remain shared and unpinned, including React Native 0.86.0.
The installed Arena API package is 0.77.0 while the snapshot declares 0.87.0.
This test uses isolated Home data and does not exercise a live Arena backend.

The bridge evaluates the kit's grouped list before FieldGroup to resolve a circular
barrel import under the CommonJS transform. The driver allows 30 seconds for the
first Compose launch. Focusing a window now uses the visibility protocol's
pre-acceptance stale-frame check. It never retries an accepted input.
Rust forwards focus and visibility to both the Activity and the separate
Compose window. AndroidX LifecycleRegistry dispatches pause and stop on hide,
then start and resume on return. The Activity does not own that Compose view.
This checks retention in a living process, without process death or disk restoration.

[Trace](../.local/matched/android-argo-compose-u25lqmhv/raw.jsonl) ·
[Summary](../.local/matched/android-argo-compose-u25lqmhv/summary.json) ·
[Lifecycle](../.local/matched/android-argo-compose-u25lqmhv/lifecycle.json) ·
[Logs](../.local/matched/android-argo-compose-u25lqmhv/logs.json)

[Settings](../.local/matched/android-argo-compose-u25lqmhv/settings.png) →
[Composer](../.local/matched/android-argo-compose-u25lqmhv/composer.png) →
[switch off](../.local/matched/android-argo-compose-u25lqmhv/toggled.png) →
[Arena Home](../.local/matched/android-argo-compose-u25lqmhv/arena.png) →
[Back](../.local/matched/android-argo-compose-u25lqmhv/resumed-4.png).
All five returns matched the changed tree and PNG bytes. Input failed as expected
while blurred and while backgrounded. One background request retried on a frame
change from 9 to 10 before acceptance. Restoring the switch and popping Composer
also reproduced the original captures. These are offscreen window captures.
The blank Arena feed, transparent Compose backdrop and absent icons limit visual coverage.

Apple M5 Pro, 48 GiB, macOS 27.2.1. One local Python driver run, persistent JSONL.
Wall time starts before encoding the request and ends after parsing the reply.
Ack measures through receipt of Rust's accepted event in the agent reader.
The next tap uses the previous reply's frame and waits for the new switch value.
No screenshot in the 20-tap loop. The 48 virtual frames per settle are simulated
work and provide no display FPS or device frame timing.

| Measurement | Count | Median or single observation (ms) | Nearest-rank p95 (ms) |
| --- | ---: | ---: | ---: |
| Fresh Argo process through paired Settings | 1 | 9919.82 | |
| Push Composer | 1 | 647.26 | |
| First toggle | 1 | 122.31 | |
| Fresh Arena process through Home menu | 1 | 6953.46 | |
| Resume Arena | 4 | 78.19 | |
| Root Back through focused Argo tree | 5 | 151.73 | |
| Inspect Argo, including background reads | 7 | 0.27 | |
| Warm toggle ack | 20 | 19.19 | 23.73 |
| Warm toggle through updated tree | 20 | 86.46 | 118.40 |
| Composer Back through Settings | 1 | 492.54 | |

The 19th of 20 samples gives a noisy p95. Maximum 251.82 ms, median reply
352 bytes including newline. Loop 1.911 s including trace writes. First open
through final capture 22.071 s. Local caches populated, no OS boot, agent model,
stock runtime, RSS or matched speed comparison. The earlier 64.64 s Arena
open in android-argo-compose-n10yf1yh included compilation and is excluded.

### Icons, the picker dialog and dark scheme in Compose, 17 December

Run `bash android-state/argo-compose.sh` and `bash android-state/argo-compose-dark.sh` with the isolated paired Run ready. Both use the pinned Argo and Arena revisions above. [HANDOFF.md](../HANDOFF.md) states what this path proves and where the prototype still imitates.

- Icons. The kit's Material Symbols resolve to the app's own files, and Expo UI's ImageLoader draws them. [Tree.kt](compose/Tree.kt) registers ExpoUIModule in a ModuleRegistry so its views find the loader.
- Picker. Touching Auto-compact renders the kit's field-picker-dialog.android.tsx. Material 3's AlertDialog creates a real `android.app.Dialog`, and [ComposeHost](compose/ComposeHost.java) treats its decor as a second window: it sizes it as `ViewRootImpl.measureHierarchy` does (the framework's preferred dialog width, 320 dp here), centres it, draws the window's dim behind it, and gives it window focus and touch. Compose's semantics for the top window become the tree, so each choice is a `radio.<label>` node with its selected state. Choosing one reaches Argo's handler, saves to the local test Server and closes the dialog; Cancel dismisses.
- Dark scheme. The kit takes its scheme from the app's own `useColorScheme`, so `systemAppearance` on the device reaches the Compose tree and an open dialog through React Native's Appearance module.
- Resources. [LayoutHost](LayoutHost.java) now configures framework resources for a normal-size 393 × 760 dp phone; before, Layoutlib chose the large-screen values. It also serves the default-locale strings of the AARs, which Material 3 reads for the dialog's pane title.

[Dialog](../.local/matched/android-argo-compose-yf8zean4/dialog.png) · [dark Settings](../.local/matched/android-argo-compose-dark-1li1tu8j/settings-dark.png) · [dark dialog](../.local/matched/android-argo-compose-dark-1li1tu8j/dialog-dark.png) · [trace](../.local/matched/android-argo-compose-yf8zean4/raw.jsonl)

| Step, one run each | Wall ms |
| --- | ---: |
| Launch through paired Settings | 3900.28 |
| Open the picker dialog | 151.64 |
| Choose an option through the saved row value | 153.02 |
| Cancel the dialog | 73.73 |
| Device to dark / back to light on Settings | 86.03 / 59.88 |
| Device to light / dark with the dialog open | 73.27 / 69.18 |

Resident memory with Composer open, one `ps` sample: 858 MiB across the process tree (Activity JVM 442, Node 193, Rust host 108, second JVM 60, esbuild 26, Python 30). Same M5 Pro, other Checkouts building, no device or stock baseline.

Host substitutes added: Compose's two dialog window styles map to the framework's empty ThemeOverlay, because AAR styles are not loaded; the dialog's size, position, dim and focus come from the host in place of the window manager. Limits: the page behind the cards was the Activity theme's window background and stayed light in dark scheme (fixed in the React Android section below); a touch outside the dialog, Back while it is open, and the multiple-choice picker are untested; nothing here has been compared with a device.

### Uniwind's own compiler and runtime, 17 December

The Compose path no longer imitates Uniwind. [uniwind-compile.mjs](argo/kit/uniwind-compile.mjs) calls the compiler that Uniwind's Metro transformer calls, on the app's global.css, and [styles.mjs](argo/kit/styles.mjs) writes its result as the module Metro would embed. [kit.mjs](argo/kit/kit.mjs) then loads Uniwind's runtime from its source, with its `.native` files, and gives it that stylesheet through `Uniwind.__reinit`. `useCSSVariable`, `useResolveClassNames`, `useUniwind` and `withUniwind` are Uniwind's. Colours pass through React Native's own `@react-native/normalize-colors`.

The transformer keeps its compiler private, so the loader appends two exports to that one file as it loads; the package on disk is untouched. Uniwind follows the device's style through the app's Appearance module.

Every capture of `argo-compose.sh` and `argo-compose-dark.sh` is byte-identical to the run before the change. Compile: 0.35 s for 492 kB, once per pinned revision, kept in .local/uniwind. Launch with the stylesheet kept: 3.75 to 4.09 s, two runs.

A pinned tree is compiled from a copy in the system's temporary folder. Tailwind's scanner drops its ignore rules for a tree inside a git-ignored folder, and then reads node_modules: 11 s and a 673 kB stylesheet with classes the app never uses.

Remaining substitutes on this path: Metro's platform file choice, and the React Native names in [hosts.mjs](argo/kit/hosts.mjs) (Platform, StyleSheet, Dimensions, PixelRatio, I18nManager, Appearance forwarding). The screens outside a Compose Host still use the earlier Uniwind shim.

### The kit's Screen through React Android's views and Yoga, 17 December

Argo `1dd85ba48ed250626aad988ad9d94e4f1f8be156`, same Mac. Run from tools/mobile-prototype.

```sh
bash android-state/argo-compose.sh
bash android-state/argo-compose-dark.sh
bash android-state/compose.sh
```

In Compose mode the bridge's title-and-children stand-in for `Screen` is gone. The kit's own `primitives/scaffolds/screen` loads through the kit loader, and what it renders is mounted by React Native's Android library rather than by code of ours.

* **Styles.** Kit code that imports `react-native` gets Uniwind's `components` module, the rule Uniwind's Metro resolver applies ([kit.mjs](argo/kit/kit.mjs)). Uniwind's own `View` wrapper resolves `className` from the compiled stylesheet. The Screen's root View arrives with `minHeight 0, flex 1, backgroundColor #fafafa` (`bg-content`), and `#0a0a0a` in dark.
* **Layout.** [yoga.sh](react/yoga.sh) builds React Native 0.88.1's `ReactCommon/yoga` and its `yogajni` binding for this Mac, 2.5 s once per React Native version, 222 KiB. React Android's `LayoutShadowNode` takes each style prop through its own `@ReactProp` setters and Yoga computes the boxes ([ReactTree.java](react/ReactTree.java)).
* **Views.** Each View is a `ReactViewGroup`, and `ReactViewManager.updateProperties` applies the same props: background, radius, border. The Expo Host is a child of its React parent and Yoga places it; before, the Host was handed the whole window.
* **Class loading.** The Activity adapter keeps stand-ins named like React Android's own classes (`ReactApplicationContext`, `UiThreadUtil` and others) for the launch path. [ReactLoader.java](react/ReactLoader.java) loads the real library for `ReactTree` ahead of them. The two sides exchange only Android views.

Substitutes on this path, each stated in the file that holds it:

* `HostReactContext`: a React context with no JavaScript runtime in the JVM.
* Feature flags: React Native's stable release overrides over its test accessor, without the C++ flag store.
* `SoLoader`: loads only the Mac build of Yoga.
* Safe-area insets are zero: the window draws no system bars.
* `expo-router`'s `Stack.Screen` is a host element. The Screen's header options reach the frame, and the title names the screen for the agent. **No peer draws the Android toolbar**, so the header is missing from the window. React Native Screens' Android classes are the next piece.
* Only `style` is sent for a View. Test ids, layout events, pointer events and accessibility props are dropped. `Text` and every other React Native view stop the run.

Results, same definitions as the sections above:

| Check | Result |
| --- | --- |
| `argo-compose.sh` | Pass. Launch 6.1 to 6.5 s, push 578 to 601 ms, warm toggle median 92 ms |
| `argo-compose-dark.sh` | Pass. The page pixel is `#fafafa` in light and `#0a0a0a` in dark; before, it stayed light. Dark switch 109 to 123 ms, light 76 to 102 ms |
| `compose.sh` | Pass |
| `check.sh` with `PROBE_LAYOUTLIB=1 PROBE_ANDROID_NAVIGATION=1`, `dialog.sh`, pinned Arena | Pass |

Launch rose from 3.75 to 5.2 s. One instrumented run put 0.9 s in compiling and evaluating 388 kit and Uniwind modules, which are recompiled on every launch; the rest is not attributed. Memory in one sample was 783 MiB (Activity JVM 388, Node 208, Rust host 91, second JVM 41, esbuild 26, Python 29).

The Screen commits twice at launch: its content claims the column, and the body loses its padding. A Compose window capture now waits for the frame that holds, and the test compares against that frame.

### The header, text, presses and shared state through React Native's own code, 17 December

Same revisions and Mac. This supersedes the last two limits listed above: the Android toolbar is in the window, and `Text`, `TextInput`, test ids, layout events and presses work.

```sh
bash android-state/argo-compose.sh        # paired phone: Settings, Composer, picker, Arena and back
bash android-state/argo-compose-dark.sh
bash android-state/argo-compose-pair.sh   # never-paired phone: Enter code, typing, the Address dialog
bash android-state/argo-compose-views.sh  # kit components on one page: layout events and presses
```

* **Header.** React Native Screens' own `ScreenStack`, `Screen`, `ScreenStackHeaderConfig` and Android `Toolbar` hold the pages. Yoga lays children out inside the frames Android reports. The agent's `back` taps the toolbar's own button, found by its accessibility label.
* **JavaScript.** [native-source.mjs](argo/kit/native-source.mjs) runs files from React Native's package through React Native's Babel preset: `View.js`, `Pressable.js`, `Pressability.js`, `Text.js`, `TextInput.js`, `TextInputState.js` ([views.mjs](argo/kit/views.mjs), [text.mjs](argo/kit/text.mjs)), and the style processors its view configs name.
* **Text.** React Android's `TextLayoutManager` measures and draws every paragraph. [TextState.java](react/TextState.java) stands in for the C++ conversion to map buffers only. A text input is a `ReactEditText`; typing goes through the focused view's own `InputConnection`.
* **Touches.** [HostRootView.java](react/HostRootView.java) hands each touch to React Android's `JSTouchDispatcher`, which finds the target, a link inside a paragraph included.
* **Events.** [event-dispatch.mjs](argo/kit/event-dispatch.mjs) runs React Native 0.88's `dispatchNativeEvent.js`, `ReactNativeResponder.js` and `EventTarget.js`, the release default. The renderer's older path pools events: it made Argo's `FittedRow` throw here, which a phone does not do. The Mac and Arena paths still use the older one.
* **Layout events.** A view that asks for `onLayout` gets its frame when that changes. The kit's `FittedRow` measures five labels and folds them to "Bug, Needs triage, Android, +2".
* **Shared state.** Expo UI's text field state is a shared object. [shared-state.mjs](argo/kit/shared-state.mjs) mirrors it over the pipe and Expo's own registry holds the Android side.
* **Frames.** A touch that changes only an Android view draws one more frame. It waits 8 ms for React's own ([settled.mjs](../settled.mjs)); without the wait a switch was painted twice, 183 ms instead of 69.
* **Launch.** The JVM keeps an ahead-of-time class cache (`PROBE_AOT=off|use|record`, [launch-cache.sh](argo/launch-cache.sh)) and a small heap; compiled kit modules are kept by hash.

Targets the agent reads: `input.<label>`, `button.<label>` for a React view that is clickable, `link.<text>` for a pressable Text inside a Text, `test.<testID>` with the text inside it, and `window.outside` while a dialog is open. Back goes to the dialog first, through its window's own key dispatch, and a touch outside it dismisses it, as Android does both.

Substitutes added on this path, each stated in the file that holds it:

* Native component names, the command channel (a command travels with the next frame) and `measure()`, which answers with the frames sent ahead of the touch.
* React Native's feature flags, at their release defaults, for the files above.
* `android.view.inputmethod.InputConnectionWrapper`, which Layoutlib leaves out, compiled from the Android SDK's source less one annotation.
* The window service: windows are added in touch mode by the host.
* Reanimated and the keyboard controller at rest, the Camera preview as an empty place, and no touch sound.
* A shared state's `set` can be read back at once; on a phone the UI thread applies it first.

Results, one run each, load 9 to 16 from other Checkouts, no device baseline:

| Step | Wall ms |
| --- | ---: |
| Launch: paired Settings / Add a Server / kit page | 1999 / 2404 / 1873 |
| Push Composer | 337 |
| Warm switch, 20 taps, median / p95 | 69 / 78 |
| Press a kit Pill / a link in a Text | 77 / 74 |
| Never-paired phone: Enter code / three digits / Address dialog | 297 / 453 / 266 |

Memory with Composer open, three samples: 798 to 802 MiB (Activity JVM 361, Node 181, Rust host 155, second JVM 60, Python 43).

Not done: dragging and scrolling React views, pointer events, the soft keyboard's own window, `values-night` resources, the multiple-choice picker, and Argo pages beyond Settings, Composer and Add a Server.

Both findings once listed here were later checked on an emulator: see the next section.

### Compared with an Android emulator, 17 December

```sh
bash android-state/argo-compose-pages.sh  # Agent access, Conversation, Accounts, Connection
python3 benchmarks/android-emulator-compare.py DEVICE.png SIMULATOR.png [LEFT TOP RIGHT BOTTOM]
```

The results are at the top of [HANDOFF.md](../HANDOFF.md). The window is now 786 x 1704 with 48 px system bars, as on the emulator. What the comparison changed here:

* **Insets.** The host sends the window's insets once a page has attached. A header that attaches again, as after Back, has dropped its own.
* **Shadows.** The last frame of each settle goes through Android's hardware drawing path. A plain `Canvas` leaves out the shadow of raised views. Earlier frames only let Compose finish its work, and a window nothing invalidated is not drawn again. Hardware drawing may round a channel by 1, so the suites compare captures through [picture.py](../android-state/picture.py) with a tolerance of 2.
* **Yoga.** [yoga.sh](react/yoga.sh) builds it without the line that clears a node's computed flex basis when it is marked dirty, to match what Fabric lays out. This is a patch to a copy of React Native's source.
* **Rebuilt views.** A Compose view that loses a prop is made again, and its parent now takes the new one.
* **One JVM.** The Activity's JVM loads the state host in its own class loader.

More of Argo's pages come from the app's own source: [source-imports.mjs](../source-imports.mjs) follows its packages' import maps, and [pages.mjs](../navigation/pages.mjs) lists the pages opened.

Substitutes added:

* Argo's `ArgoSkeleton` view is a plain container. Its loading placeholders are not drawn.
* `ArgoWindowCapture` is reported present, so its switch shows as on a phone; taking a picture does not work.
* Reanimated at rest: a timed change is its end value.
* On the hand-drawn path, the Mac window always draws its controls as active.

Found in Argo, app source unchanged:

1. Confirmed: after OK in the Address dialog the row does not show the saved address. React sends the new `supportingContent` slot, but Expo UI's `ListItem` does not recompose when a child is added. Do not work around this in the host: a phone shows the same.
2. Confirmed: with the keyboard open on Enter code the Address section is blank.
3. Confirmed: status bar icons stay white on the light theme.
4. Simulator only: Connection's values stay blank when they arrive after the first composition, probably for the reason in 1.

The collapsing code field reported earlier was an error in this host's Yoga, not in Argo.

### Android switch motion inside Argo's Activity

With the isolated pair-local Run ready, run `bash android-state/argo-frames.sh` from tools/mobile-prototype.
The driver opens paired Settings, taps Composer and arms a single capture just before
touching Follow-up suggestions. It restores the initial setting and checks three
Activity down/up pairs. The ordinary agent path has no per-frame readback.
The diagnostic requests Android's hardware drawing path on each of the next
48 virtual display ticks after the React mount, including otherwise clean frames.
It saves the top 400 pixels of the 786 px wide window. Render time covers
callbacks, layout, drawing and buffer readback. PNG compression and writing
follow the timer and still perturb the run. This cannot measure device FPS.

[Captured frames](../.local/matched/android-frames-q2u3hn5i/strip.png) ·
[Motion measurements](../.local/matched/android-frames-q2u3hn5i/motion.json) ·
[Input and state](../.local/matched/android-frames-q2u3hn5i/trace.jsonl)

Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156, light theme, off to on.
The strip shows frames 0, 4, 7, 11, 20 and 34 in reading order. The middle scanline
of the track gives thumb centres at x = 649.5, 649.5, 652, 660.5, 669.5, 678,
684.5, 689.5 and 692 px through tick 8. The trailing 160 × 144 px area first
matches the final screenshot at tick 34 and stays there through 47, allowing
12 levels per RGB channel for rounding. Virtual steps are 16,666,667 ns.
Median diagnostic traversal was 15.25 ms. No matched emulator motion capture.

[Ordinary replay](../.local/matched/android-argo-compose-pu2o5s9z/raw.jsonl) ·
[Summary](../.local/matched/android-argo-compose-pu2o5s9z/summary.json)

Separate run with frame capture disabled, same pinned apps on M5 Pro, 48 GiB,
macOS 27.2.1, heavy concurrent load (one-minute load average 82.51 just after).
Cached launch preparation excluded. Argo open 4227 ms, Arena open 4400 ms,
five Arena Back returns to retained Argo median 102 ms. Twenty scripted warm
switch actions through the next parsed tree measured 160 ms median and 200 ms
nearest-rank p95 (19th sample in sorted order). Median ack 39 ms, median reply
361 bytes. Total including captures 17.41 s. No model calls or stock control in
this run. Environment contention prevents attributing differences to code changes.

The [second motion trace](../.local/matched/android-frames-n7d7sgsr/motion.json)
repeated the same thumb positions and final stable tick, with a 13.90 ms median
diagnostic traversal. Compare the saved emulator Composer image with the off
state using the same crop on each side, including the switch and its surrounding
row background, with the following command from tools/mobile-prototype.

```sh
python3 benchmarks/android-emulator-compare.py .local/device/composer.png .local/matched/android-frames-n7d7sgsr/before.png 610 192 770 336
```

The [second ordinary replay](../.local/matched/android-argo-compose-5k6rpoyq/summary.json)
also passed. Warm action median was 105.09 ms and p95 was 139.48 ms for 20 actions.
Both runs are scripted. The variation between runs warrants a quiet-machine baseline.

### Android editing and keyboard occlusion

Run `bash android-state/argo-insets.sh` from tools/mobile-prototype with the isolated
pair-local Run ready. The script uses a fresh local phone identity. It never submits
the pairing form. Run `bash android-state/argo-compose-pair.sh` to test without an inset.
The device API's type operation accepts a half-open UTF-16 range, for example
`{"op":"type","app":"argo","target":"input.code","replace":[1,2],"text":"","until":{"id":"input.code","value":"42"}}`.
The selected editor must already be focused. Invalid bounds, including offsets
within a surrogate pair, are rejected before sending input. The native call uses
setSelection and commitText or deleteSurroundingText. Tests check a middle digit
deletion and reinsertion in ReactEditText, prefix replacement in Expo's Compose
dialog and continuation at the preserved caret after closing the dialog.

The optional 606 px IME inset is a fixture measured on the saved API 37 images
at 786 × 1704. Android editor focus controls visibility. The host dispatches
WindowInsets.Type.ime(), positions the dialog within the remaining space and
supplies the keyboard controller's final height and progress to Argo's own
PinnedFooterKeyboard hook. It intercepts Back before the dialog or Activity
while the inset is present. Argo keeps focus and regains the Address row.
Zero-area targets are excluded. This is a partial window manager implementation.
No IME process, keyboard keys, slide animation, predictive Back or real OS
input method service run. No stock action timing is inferred from screenshots.

### Native iOS boundary

Run `python3 benchmarks/ios-bindings.py` to inspect the cached app.argo.dev simulator
products. It intersects undefined symbols from ExpoUI and ExpoGlassEffect objects
with imports in each executable. These caches have unknown source revisions.
Both inspected executables reference SwiftUI Picker, UIKit UIGlassEffect and
UIVisualEffectView. An import does not prove that a control was rendered.
Explicit device requests with `"platform":"ios"` fail before creating a window or
changing the foreground task. The legacy no-platform path still offers macOS
diagnostics. Never count its AppKit window or SwiftUI menu as an iOS result.
The independent host does not implement iOS SwiftUI or UIKit presentation.

### Inset replay, 17 December 2026

Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156, Apple M5 Pro 48 GiB,
macOS 27.2.1. The independent host ran two complete inset cases.
[First trace](../.local/matched/android-argo-pair-u7mthjzg/raw.jsonl) ·
[Repeat trace](../.local/matched/android-argo-pair-tc4s3w1i/raw.jsonl) ·
[Native edit classes](../.local/matched/android-argo-pair-tc4s3w1i/edits.json) ·
[Insets and Back](../.local/matched/android-argo-pair-tc4s3w1i/insets.json)

| Python request through parsed reply, ms | First | Repeat |
| --- | ---: | ---: |
| Fresh phone to Add a Server | 5950.23 | 10363.59 |
| Type 4a82 through filtered 482 | 312.77 | 456.01 |
| Delete middle digit | 82.23 | 124.91 |
| Insert it again | 94.42 | 112.37 |
| Back through Address row visible | 82.50 | 118.38 |
| Replace mac with test in the dialog | 63.12 | 72.64 |

The first used prepared classes directly. The repeat used argo-insets.sh.
Recording the optional paired JDK cache timed out in a separate attempt. The
fresh-phone script now skips that preparation. The Mac was busy (one-minute
load average 118 just after the repeat). No percentiles, model time or speed
claims from two scripted samples.

Run `python3 benchmarks/ime-window.py .local/matched/android-argo-pair-tc4s3w1i`.
The comparison uses the saved API 37 Argo reference. Pixels differing by more
than 12 in any RGB channel between y=48 and y=1098 measured 0.030% for
[digits](../.local/matched/android-argo-pair-tc4s3w1i/digits.png) and 0.207%
for [Address](../.local/matched/android-argo-pair-tc4s3w1i/address.png).
Extending the region to y=1656 includes the missing keyboard and raises these to
20.990% and 34.774%. Both regions omit the system bars. This is a static
comparison only. The prior host captures without an inset differed by 28.871%
and 63.713% respectively across the latter region.

### Continuous switch input through the controlled mount

The earlier diagnostic began after the touch traversal. This hid 48 virtual
ticks (800 ms at 60 Hz) advancing between a queued Expo event and the JS
driver reading it. ComposeHost now hands a queued view event in the main
window to React immediately after touch dispatch. The normal mount receives
the next display tick. Modal windows and touches without queued events retain
the previous traversal. A three-tick hold and three ticks after release
remain part of synthetic input. The display uses virtual time, independent
of the elapsed time to run or export a frame.

Run `bash android-state/argo-frames.sh` with pair-local ready. The capture
now includes input ticks -6 through -1 and traversal ticks 0 through 47,
once per direction. It requires a logged event handoff on tick -1, 54
consecutive display timestamps spaced 16,666,667 ns per direction, actual
intermediate thumb positions, final convergence and restoration.

[Forward](../.local/matched/android-frames-q3ntqf__/motion.json) and
[reverse](../.local/matched/android-frames-q3ntqf__/reverse/motion.json)
both converged at tick 33 for the full trailing crop. Median measured
traversal with readback was 16.59 and 17.48 ms respectively. See the
[forward strip](../.local/matched/android-frames-q3ntqf__/strip.png) and
[reverse strip](../.local/matched/android-frames-q3ntqf__/reverse/strip.png).
These measurements cannot establish motion parity with a stock device.

[Separate multi-app run](../.local/matched/android-argo-compose-6nrni0s4/summary.json)
on M5 Pro with the same pinned sources. 20 scripted warm toggles, median
ack 7.23 ms, median updated tree 114.72 ms and nearest-rank p95 148.90 ms
(19th observation sorted), 361 bytes median. Five returns from Arena to
retained Argo passed, median 138.75 ms. Script wall time 102.01 s including
captures and an Arena local recompilation. Launch in this run is unsuitable
for a comparison. No model or stock device timing.

For the retained Android switch run, use
`python3 android-state/motion-review.py .local/matched/android-frames-q3ntqf__`
from tools/mobile-prototype. This checks the 108 consecutive sample timestamps
across the reversal, contact hold, and endpoints against the saved frame
indices. On the 786 px window the thumb scanline moved from x=649.5 to
689.5 and back. First displacement above 1 px was tick 2 in both directions.
The crop stayed within 12 levels per channel of its endpoint from tick 33.
The scanline overshot each final center by 2.5 and 4 px respectively.
Those are estimates from the rendered thumb, not its layout coordinates.
The clock is virtual. No stock motion series exists for this evidence.

### Argo keyboard inset motion on the Android Activity, December 18

With the isolated pair-local Argo Run ready, run
`bash android-state/ime-motion.sh` from tools/mobile-prototype. It creates
a fresh unpaired local phone. It never submits a code. Stop the owned Run
afterwards. No Android APK, emulator, real keyboard or device permission.
Argo pin 1dd85ba48ed250626aad988ad9d94e4f1f8be156. Host base
5ca41f0f4a1faefda7c413e2b9a98432021d76b1 plus local prototype changes.

The driver taps Enter code instead and observes the actual focused Android
editor. It advances show, types 482 via InputConnection and sends Back.
The window consumes Back for the IME. Hide retains focus and the typed code.
The ordinary non-stepped Address dialog and editing test passed separately
in [this trial](../.local/matched/android-argo-pair-hekotz7m/times.json).

The opt-in host dispatches Android WindowInsetsAnimation prepare, final
window insets, layout, start, progress and end through Layoutlib. A callback
on the Activity content forwards the IME bottom via Rust to the existing
JS shared-value adapter. The app's PinnedFooterKeyboard worklet computes
the lift. Yoga, Android and Compose lay out and draw the actual button.
The input service is absent. The host selects the installed API 37
android/view/InsetsController.java synchronized curve (0.2,0,0,1) and
285 ms duration. Occlusion 606 px comes from the archived 786 × 1704
reference. The driver advances the virtual Choreographer by 16,666,667 ns
per step and clamps the final fraction at 1. The initial sample and 18
steps cover 300 virtual ms. This is a stepped diagnostic, without real
time pacing, predictive Back, gesture interruption, dialog animation,
a keyboard surface or actual Reanimated and keyboard controller runtimes.

[Start](../.local/matched/android-ime-motion-k0mow0_1/show-0-progress.png) ·
[Rising](../.local/matched/android-ime-motion-k0mow0_1/show-5-progress.png) ·
[Shown](../.local/matched/android-ime-motion-k0mow0_1/show-18-end.png) ·
[Returning](../.local/matched/android-ime-motion-k0mow0_1/hide-5-progress.png) ·
[Hidden](../.local/matched/android-ime-motion-k0mow0_1/hide-18-end.png) ·
[Callbacks](../.local/matched/android-ime-motion-k0mow0_1/callbacks.json)

Connect's measured top moved from y=1424 to 866 and back. All ten
sampled frames per run matched the semantic positions at x=142. The
checker rejects discontinuous virtual time, lost focus, lost text,
stale layout, unconsumed Back and missing lifecycle events.

### Cost of exporting every frame

With PROBE_NATIVE_WINDOW_ONLY=1 the Rust agent retains Android window
rendering, skips exporting a second PNG into the legacy desktop surface
on every mount and serves the actual Android image on demand. Only the
stepped test opts in automatically. To repeat the interleaved comparison
use the same isolated Run and execute sequentially.

```sh
export JAVA_TOOL_OPTIONS=-XX:ActiveProcessorCount=2
for mode in 0 1 0 1; do
  PROBE_NATIVE_WINDOW_ONLY=$mode bash android-state/ime-motion.sh || exit 1
done
# Substitute the four printed directories in run order.
python3 -B android-state/ime_compare.py .local/matched/android-ime-motion-{02z9z_6b,gg_pyb3p,26xsio4m,k0mow0_1}
```

M5 Pro, 18 logical cores, 48 GiB, macOS 27.2.1. Same compiled host,
JDK application archive disabled, light theme, two fresh processes per mode.
[Raw A1](../.local/matched/android-ime-motion-02z9z_6b/actions.jsonl) ·
[B1](../.local/matched/android-ime-motion-gg_pyb3p/actions.jsonl) ·
[A2](../.local/matched/android-ime-motion-26xsio4m/actions.jsonl) ·
[B2](../.local/matched/android-ime-motion-k0mow0_1/actions.jsonl) ·
[Comparison](../.local/matched/android-ime-motion-k0mow0_1/comparison.json)

| Local driver measurement | Export each mount | On demand |
| --- | ---: | ---: |
| Fresh open to first tree, ms | 4632, 3921 | 4500, 3895 |
| Step to updated tree, median / p95 ms | 42.298 / 52.691 | 8.146 / 16.970 |
| Median full response bytes | 431 | 429 |
| Type 482 to observed value, ms | 222, 182 | 119, 147 |
| Back to start of hide, ms | 55, 45 | 18, 14 |
| Stale frame rejections retried | 0 | 2 |

Each step is timed from before JSON encoding and pipe write to receipt of
the new full tree line. Includes driver, IPC and app work. Sums rejected
requests and recovery inspections into the corresponding successful step.
The two modes produced identical action trees and images within two RGB
levels per channel. Explicit screenshot requests and model time are excluded.
No model drove this replay. Nearest-rank p95 across 72 correlated steps
per mode, only two runs each. These are neither stock measurements nor
display frame times. No matched Android Emulator motion recording exists.
