> Written before the port to Kotlin and TypeScript (18 December 2026). The findings stand; commands that name `.py` files, `run.sh --agent`, `device.py` or the Rust host no longer exist. Current use: [README](../README.md).

# React Native Android lifecycle on the independent host

From tools/mobile-prototype, with [local paired Argo and guest Arena](../benchmarks/DEVICE.md) ready, run

```sh
bash android-state/check.sh
```

This compiles Kotlin/JVM classes from installed sources with Android Studio's bundled compiler and JBR. It uses no Android app build, Gradle resolution, APK, emulator, ADB, signing or external data. Re-run the same command after changing dependencies. For interactive use after the check, run `PROBE_ANDROID_STATE=1 bash pin.sh python3 device.py` and send one JSON object per line.

```jsonl
{"app":"argo","op":"open"}
{"app":"argo","op":"windowFocus","focused":false}
{"app":"argo","op":"inspect"}
{"app":"argo","op":"windowFocus","focused":true}
{"app":"arena","op":"open"}
{"app":"argo","op":"open"}
```

## Source and compatibility boundary

- Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156 uses React Native 0.88.1. Arena 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3 uses 0.86.0. The [Argo](../.local/android-state/argo.sha256) and [Arena](../.local/android-state/arena.sha256) inputs include their own installed Android AppStateModule.kt, Callback, LifecycleEventListener, WindowFocusChangeListener, LifecycleState and ReactModule. AppStateModule.kt has SHA-256 0c138c2fadf87c3e27c64dd8ead2df8d90d0cd001fc01a9ecd393074857822c9 in both installations. All six sources compile unedited.
- [Context](Context.kt) implements ordered lifecycle listeners and one focus listener, lifecycle state, the active-instance check, event delivery and a string map. The adapter chooses blur then pause when hiding and resume then focus when showing. The installed module decides what events and values are emitted. [Spec](Spec.kt) supplies the base-class contract in place of generated TurboModule bindings. Its context is non-null, producing a redundant null-check warning in the installed source. [Activity](Activity.kt) holds a read-only launch intent and shared configuration for Argo. [Host](Host.kt) checks getCurrentAppState after each command. Shutdown exercises destroy and suppression of a late focus event, then invalidation. There is no Android system Activity runtime.
- The Rust host keeps one local JVM per open app, uses its exported initial state, and forwards the events over a private pipe. The [JS bridge](../lifecycle/bridge.mjs) runs the installed AppState and emitter modules with Android selected for this module only. Its observer verifies focus and blur separately from active and background. The host rejects input on a blurred window, suppresses repeated identical focus requests and rejects the iOS-only notification operation in this mode.
- Window focus is an agent-controlled lifecycle input, separate from text-field focus and OS window activation. The real app listener path remains the [paired hook and offline guest adapters](../lifecycle/README.md). Both windows, navigation and text controls retain the Mac and iOS-oriented rendering path. No Android UI, ART, JNI, process recreation, Android OS lifecycle ordering, hardware permission or native Android parity is established.

## Results

[Raw requests](../.local/matched/android-state-4qdkowak/samples.jsonl) · [Argo events](../.local/matched/android-state-4qdkowak/argo.json) · [Arena events](../.local/matched/android-state-4qdkowak/arena.json) · [default iOS module regression](../.local/matched/device-00b9jv0d/raw.jsonl).

17 December 2026, Apple M5 Pro, 48 GiB, macOS 27.2.1. The scripted client times request write through parsed reply on one persistent pipe. The host executables and Kotlin jars were prebuilt. First opens include new processes and JVM startup. Opening Arena includes hiding Argo. Each warm switch includes hiding the prior window and reading the restored tree. No screenshots or model time are included. One run with too few samples for a tail estimate.

| Destination | First open ms | Warm switch samples ms | Median warm ms | Blur / refocus ms |
| --- | ---: | --- | ---: | --- |
| Argo | 789.153 | 19.704, 18.886, 18.302, 33.166 | 19.295 | 11.228 / 0.330 |
| Arena | 1025.311 | 27.379, 29.730, 31.858 | 29.730 | 24.325 / 0.254 |

Kotlin and JS event order matched. Focus loss alone kept the frame and active state unchanged. Four Argo resumes produced four encrypted system.info replies on the existing connection. Three Arena resumes reached the offline session check. Both apps navigated away and back after switching. Treat these as hybrid host measurements only.

## Android appearance configuration

Run `bash android-state/appearance.sh` from tools/mobile-prototype with the local pair-local Server ready. This extends the lifecycle path above. It compiles each installed RN AppearanceModule.kt and UiModeUtils.kt unedited with that app's AppStateModule. See [Argo inputs](../.local/android-state/argo.sha256) and [Arena inputs](../.local/android-state/arena.sha256). The scripted test creates its own isolated Argo preference key and uses the retained offline Arena guest. No Android application build, signing, emulator or system settings are involved.

The [JVM adapter](Appearance.kt) changes the night bits in a private [Configuration](Configuration.kt), preserving the normal device type. The installed UiModeUtils reads the bitmask and AppearanceModule supplies getColorScheme, configuration change filtering, event payloads and setColorScheme dispatch. The original trial used the application context. Argo now attaches a minimal Activity sharing the same resources. Arena continues to use the application context. The adapter supplies Resources, a generated-spec substitute, an annotation, a Kotlin map, immediate main-thread dispatch and [AppCompat mode storage](NightMode.kt). Configuration delivery is explicit. There is no actual Activity, resource reinflation, Android UI toolkit, JNI color cache invalidation or system theme provider.

The first onConfigurationChanged publishes a native event before JS subscription. Rust checks that event against the getter and seeds the initial JS snapshot. Subsequent callbacks travel through the existing per-app JVM pipe and React Native Appearance.js. The script verifies no RCTAppearance notifications on the Android path. Mac views consume the effective scheme. Argo still uses the iOS-oriented Expo picker and the existing adapters. Arena keeps its own light app theme. This does not establish Android visual fidelity.

The direct module checks start dark, set light, request auto, then request unspecified. Argo RN 0.88.1 switches to dark on auto and suppresses the redundant unspecified. Arena RN 0.86.0 stays light on auto and switches to dark on unspecified. Rust maps the Arena follow-system request accordingly. Arena's guest screen does not itself expose a manual override. The module-level check exercises this distinction.

### Evidence

[Argo events](../.local/matched/android-style-mmxz58_g/argo.json) · [Arena events](../.local/matched/android-style-mmxz58_g/arena.json) · [Saved Light then System](../.local/matched/android-style-mmxz58_g/restored.json) · [Argo view](../.local/matched/android-style-mmxz58_g/restored-dark.png) · [Arena view](../.local/matched/android-style-mmxz58_g/final-arena.png) · [Lifecycle regression](../.local/matched/android-state-7ryxgj_u/samples.jsonl).

Same revisions as above on M5 Pro, 48 GiB, macOS 27.2.1. One prebuilt trial per module path using [the same script](../benchmarks/shared-style.py), Mac rendering and fixture. First Argo and Arena opens include process startup and, in the Kotlin run, one JVM per app. Arena open also hides Argo. Warm requests alternate light and dark on background Argo Settings and foreground Arena Language & Region. Measure script write through both parsed semantic replies, including driver preflight. Exclude model, captures, build and duplicate requests. Nearest-rank p95 is the second slowest of 20. Different reply fields and sequential trials preclude speedup claims.

| Independent host modules | Argo first open ms | Arena first open ms | Warm median ms | Warm p95 ms | Response bytes |
|---|---:|---:|---:|---:|---:|
| [Android Kotlin](../.local/matched/android-style-mmxz58_g/raw.jsonl) | 606.12 | 780.88 | 10.904 | 15.756 | 476–482 |
| [iOS Objective-C++](../.local/matched/shared-style-ixmakn9_/raw.jsonl) | 531.46 | 814.06 | 10.318 | 11.921 | 445–450 |

Both paths passed stale-frame and invalid-style rejection, 20 effective changes, duplicate suppression, unchanged Arena capture, Argo Light override, relaunch under dark and restoration to System. The [earlier Kotlin run](../.local/matched/android-style-1gt2chc5/raw.jsonl) included native rebuilds and is excluded.

## Hardware Back through both navigation listeners

Run the same check.sh above. For an interactive request, take the frame from the preceding Composer observation and replace 24 below.

```jsonl
{"op":"hardwareBack","app":"argo","at":24,"until":{"id":"button.composer","enabled":true},"full":true}
```

The host sends a button command over its persistent JVM pipe. Each app's unmodified DeviceEventManagerModule.emitHardwareBackPressed creates the timestamp and event. Rust forwards it into the installed RCTDeviceEventEmitter, BackHandler.android.js and HardwareBackPressEvent. React Native's own Event internals run in the existing JS process. The test matches the native and JS timestamps one for one. Input from blurred, background or stale frames is rejected before Kotlin dispatch.

Arena runs the bundled React Navigation listener. Argo runs Expo Router's fork/useBackButton.native.js with its CommonActions and StackRouter. The [navigation ref](../navigation/routes.mjs) exposes stack depth and forwards dispatchSync to the host React reducer. This adapter does not implement synchronous commit guarantees. Both paths still use the existing Mac navigation surface and host transitions. Kotlin signature substitutes include a generated spec, a restricted Uri type, a ProGuard annotation, a map and immediate JVM main-thread execution. The Rust and Node pipes stand in for the Android bridge. At root the JS fallback calls the real Kotlin invokeDefaultBackPressHandler and a counted host callback. The response reports handled=false and defaultInvoked=true. There is no task exit, predictive gesture, Activity, OS key injection or IME interception.

[Raw requests and responses metadata](../.local/matched/android-state-5re1t_67/samples.jsonl) · [Argo events](../.local/matched/android-state-5re1t_67/argo.json) · [Arena events](../.local/matched/android-state-5re1t_67/arena.json)

Same hardware and revisions as above. Three cycles per app in one scripted run after launch. Times start immediately before writing the Back request. Ack ends when the Python reader receives Rust acceptance after Kotlin dispatch. Ready ends after parsing the full semantic reply with a newer frame, no pending transition and the destination button enabled. Excludes prior inspection, build, launch and model time. These are host timings only. The three samples per action are too few to characterize tail latency.

| Route | Median ack ms | Ready samples ms | Median ready ms | Reply bytes |
|---|---:|---|---:|---:|
| Argo Composer → Settings | 0.542 | 407.172, 399.454, 411.147 | 407.172 | 845 |
| Arena Language & Region → Profile | 1.211 | 347.592, 343.487, 354.063 | 347.592 | 459 |
| Arena Profile → Home | 1.112 | 348.748, 345.195, 351.945 | 348.748 | 768 |

## Incoming links across retained apps

Run `bash android-state/links.sh` from tools/mobile-prototype with pair-local ready. The switcher accepts exactly one private development URL.

```jsonl
{"op":"openURL","app":"argo","url":"argo:///settings/composer"}
```

The script compiles both installed versions of IntentModule.kt unchanged and checks each in a separate JVM. [Launch adapter](Links.kt) calls getInitialURL before Activity attachment. The pending promise resolves once on the lifecycle listener's resume. A second direct read must agree. VIEW with the Composer URI resolves that URI. MAIN resolves null both with and without the same URI. AppState registers after initial attachment. The host checks active, pause, resume and a new URI event for each case.

Only Argo accepts the link in the app test. Rust passes the resolved launch value to the cached Android getter in [Linking.js integration](../lifecycle/bridge.mjs). For warm links, the switcher restores Argo first if necessary. The installed DeviceEventManagerModule.emitNewIntentReceived emits the URI. The script checks the RN Linking listener, Argo +native-intent.ts redirect, StackRouter action, controller callbacks, initial stack depth, transition frames and hardware Back to Settings. It rejects stale frames, altered URLs and duplicate pushes. Arena remains on Language & Region with identical semantics and PNG bytes after each cycle. Composer captures match across the three delivery modes. The observed Composer surface lacks a visible Back button even though Back is available through the agent.

[Android module requests](../.local/matched/launch-links-kdl1ao2s/raw.jsonl) · [Callback and frame trace](../.local/matched/launch-links-kdl1ao2s/trace-0.json) · [Composer](../.local/matched/launch-links-kdl1ao2s/initial.png) · [Settings](../.local/matched/launch-links-kdl1ao2s/back.png) · [Retained Arena](../.local/matched/launch-links-kdl1ao2s/language-2.png) · [Objective-C++ regression](../.local/matched/launch-links-p5xr6s8w/raw.jsonl) · [Appearance regression](../.local/matched/android-style-o2u4nf4m/raw.jsonl)

Same hardware and revisions as above. Three cycles per path, sequential, prebuilt, from scripted JSONL write through parsed full semantic destination. Excludes screenshots, model time and the [first run with compilation](../.local/matched/launch-links-u8thny8b/raw.jsonl). Initial includes hiding Arena, starting a fresh Argo process and pairing. Resume includes switching from Arena. Active starts on Settings. Three observations per mode do not support tail estimates.

| Independent host | Fresh process median ms | Resume median ms | Active median ms |
|---|---:|---:|---:|
| Android RN modules | 494.986 | 467.877 | 456.593 |
| Objective-C++ RN modules | 410.634 | 465.971 | 456.559 |

Android hardware Back median was 406.562 ms across nine returns. The Objective-C++ regression used the existing host Back action. Both render through Mac surfaces. The minimal Activity, Intent, Uri, Resources, listener collection, Promise and generated-spec adapters cover only this incoming path. The switcher selects the recipient explicitly. No manifest resolution, package manager, Android task manager, external intent launch, NFC, ART, stock rendering or OS-level comparison is established. Outbound calls are unavailable.

## Transition scale and accessibility callbacks

Run `bash android-state/motion.sh` in tools/mobile-prototype with the private pair-local Run ready. This uses installed Kotlin/JVM and JS sources and the existing Mac renderers. Both versions of React Native AccessibilityInfoModule.kt compile in full. [Argo inputs](../.local/android-state/argo.sha256) · [Arena inputs](../.local/android-state/arena.sha256).

The [resolver](Resolver.kt) stores a private TRANSITION_ANIMATION_SCALE and dispatches on the JVM main thread to registered ContentObservers. Each application's installed module parses the raw value, compares with its cached state, emits reduceMotionDidChange and supplies the getter. The [test](motion.sh) checks absent and invalid settings, zero with decimal comma and decimal point, repeated values, detached observers during pause and callback on resume. The [JS bridge](../lifecycle/bridge.mjs) runs Android AccessibilityInfo.js, mapping the native event to reduceMotionChanged and checking the cached Kotlin result. The agent's reduceMotion request takes a boolean and the current frame. The setting is per running process. It does not update other windows or persist on relaunch.

[Motion.kt](Motion.kt) supplies the initial resume to a newly registered module. The generated spec, thread handler, settings interfaces and context are host adapters. No real settings or accessibility service is accessed. Secure settings are absent. Service, announcement and timeout behavior is unsupported. The [controller runtime](../arena/stack/runtime.mm) interprets zero as nonanimated, completes the mounted controllers without scheduling a slide and withholds ready state until the JS listener handles Settled and returns a frame. This policy is implemented by the prototype. Android's Activity, WindowManager, FragmentManager and renderer are absent. Normal mode still uses the host slide. Neither mode establishes Android visual or timing parity.

### Measured run

M5 Pro, 48 GiB, macOS 27.2.1, same revisions above. Prebuilt, sequential, no model. Ten push and hardware Back pairs per app per mode, reduced first. Argo opens Composer from paired Settings. Arena guest opens Profile from Home. Each block checks 20 Settled events, 80 ordered JS appearance callbacks and return to the original semantic tree. The first pushed screen capture per mode was byte-identical within each app. Both apps resumed with focus after switching. Reduced mode emitted zero intermediate slide records. Normal Argo emitted 400 and Arena 420. Those counts are host draw logs, not presented display frames.

[Raw JSONL](../.local/matched/android-motion-fc0z972h/raw.jsonl) · [Argo reduced](../.local/matched/android-motion-fc0z972h/argo-True.json) · [Argo normal](../.local/matched/android-motion-fc0z972h/argo-False.json) · [Arena reduced](../.local/matched/android-motion-fc0z972h/arena-True.json) · [Arena normal](../.local/matched/android-motion-fc0z972h/arena-False.json) · [Composer](../.local/matched/android-motion-fc0z972h/argo-True.png) · [Profile](../.local/matched/android-motion-fc0z972h/arena-True.png)

Times in ms from scripted JSONL write through Python reader acceptance or the parsed full semantic tree with destination enabled and no pending transition. Captures, logs, prior observation, startup and preference changes are excluded. At n=10 per row nearest-rank p95 equals the maximum. The fixed ordering and deliberately different animation work preclude an engine speedup claim. Arena uses direct guest callbacks for forward input in this mode. Both returns exercise Kotlin hardware Back.

| Destination | Motion | Median ack | Median ready | p95 ready | Median reply bytes |
|---|---|---:|---:|---:|---:|
| Argo Composer | Reduced | 0.286 | 13.101 | 49.307 | 849 |
| Argo Composer | Normal | 0.646 | 454.714 | 460.714 | 851 |
| Argo Settings | Reduced | 0.304 | 20.570 | 31.200 | 843 |
| Argo Settings | Normal | 0.632 | 410.268 | 416.566 | 845 |
| Arena Profile | Reduced | 1.277 | 12.228 | 31.265 | 420 |
| Arena Profile | Normal | 2.873 | 352.326 | 358.417 | 421 |
| Arena Home | Reduced | 0.978 | 8.544 | 10.898 | 765 |
| Arena Home | Normal | 1.582 | 347.692 | 355.663 | 768.5 |

An earlier run overflowed the 4,096-line log ring. The recorded run uses a 16,384-line ring via PROBE_MOTION_TRACE only for this test. Arena retained 5,025 records.

### Shared setting across retained apps

Run `bash android-state/shared-motion.sh` with pair-local ready. In device.py, omitting the app applies the setting across the private device. The app-specific form above remains available for isolated per-process tests.

```jsonl
{"op":"reduceMotion","enabled":true}
{"op":"open","app":"argo"}
{"op":"open","app":"arena"}
{"op":"reduceMotion","enabled":false}
{"op":"open","app":"argo"}
```

The switcher owns one desired value until device.py exits. An optional at object must contain the current frame of each running app. Preflight rejects stale snapshots before changing the value. After preflight, delivery is sequential and errors identify individual failures. There is no cross-process rollback. Reapplying the value retries delivery. Each JVM holds a private resolver. A newly opened process seeds it before constructing AccessibilityInfoModule. Rust validates the Kotlin getter against the requested value and supplies the initial JS snapshot. No change callback is synthesized on launch.

While paused, the installed module unregisters its content observer. A write updates the resolver and reports the old effective value, with deferred=true if reconciliation is needed. On resume the module rereads the value. Rust checks the resulting event against the getter, then JS dispatches active, any changed motion value and focus before the switcher returns the retained tree. Reversing a write before resume generates no extra JS change. No machine or phone setting changes.

[Raw session](../.local/matched/shared-motion-u37m3e6g/raw.jsonl) · [Paused Argo](../.local/matched/shared-motion-u37m3e6g/argo-hidden.json) · [Resumed Argo](../.local/matched/shared-motion-u37m3e6g/argo.json) · [Arena](../.local/matched/shared-motion-u37m3e6g/arena.json) · [Relaunched Argo](../.local/matched/shared-motion-u37m3e6g/reopened.json)

One scripted session on the same machine and revisions above checked both initial getters, stale-frame rejection, duplicate suppression, coalescing while both apps were hidden, animated and immediate push/Back behavior, and relaunch with the shared setting retained. Two changes with Arena active and Argo paused took 0.759 and 2.322 ms from JSONL write to parsed switcher response, 256 and 257 bytes. These times exclude Argo's subsequent resume and navigation. [80-transition regression](../.local/matched/android-motion-07xjsd2j/raw.jsonl) and [nine incoming links](../.local/matched/launch-links-xmlsxqiw/raw.jsonl) passed. The two private JVMs and Mac navigation surfaces remain host approximations.

## Arena Search keyboard insets and Back

Run `bash android-state/ime.sh` from tools/mobile-prototype. This selects the private offline history fixture and PROBE_ANDROID_IME. Neither APKs nor system keyboard access are involved.

[Build adapter](keyboard-source.py) extracts checkForKeyboardEvents and createKeyboardEventPayload unchanged from each installed ReactRootView.java. javac compiles them into a [private window adapter](Keyboard.java.in). The build hashes both source and generated unit. The adapter provides the visible display rectangle, Insets, ViewCompat lookup, ADJUST_RESIZE parameters, density one, a writable event map and event sink. Each app's Java unit is tested for repeated show suppression, a visible height change from 280 to 310, hide and duplicate hide suppression. Only Arena exercises these methods in app navigation.

The 393 × 760 test window has a 24-unit bottom bar. A simulated 304-unit combined bottom inset gives a 280-unit IME and screenY 456. Rust sends the Java payload through the app's RCTDeviceEventEmitter to the installed Keyboard.js and KeyboardAvoidingView.js Android branches. The app requests padding. The Yoga child starts at 60 and ends at 456 when shown, then 760 after Back. (Runs before 17 December 09:54 started it at 118: Arena still saw an iOS Platform and added its iOS-only 58-unit margin.) TextInputState invokes Android focus and blur command bindings backed by the existing Mac editor. The agent writes the whole synthetic query. There is no Android EditText, InputMethodManager, keyboard rendering, composition, suggestion service or OS key injection.

The first Back is consumed by the host inset controller while the input retains focus. The response waits for both Keyboard.isVisible() to be false and zero inset padding. An explicitly pinned stale request is rejected. Unpinned local surface capture accepts the latest frame, allowing a duplicate layout commit after inset delivery.

```jsonl
{"app":"arena","op":"hardwareBack","at":10,"until":{"id":"keyboardInset","value":"0"}}
```

Replace 10 with the observed generation. The original inset-only run rejected a second Back before dispatch. The dialog implementation below supersedes that behavior. Arena's src/screens/independent/SearchHistory/index.tsx supplies onAccessibilityEscape and a background press, but no onRequestClose on its Modal. The host blocks fallthrough to the underlying navigator. No stock result is inferred. The script closes through the app's background button.

### Evidence

[Driver](../benchmarks/android-ime.py) · [Raw responses](../.local/matched/android-ime-6e5bpjwu/raw.jsonl) · [Native and JS events](../.local/matched/android-ime-6e5bpjwu/trace.json) · [Shown inset](../.local/matched/android-ime-6e5bpjwu/shown.png) · [Hidden inset](../.local/matched/android-ime-6e5bpjwu/hidden.png)

Arena 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3 on the same M5 Pro host. Five consecutive cycles on one open Search screen. JSONL write to acceptance and parsed response, excluding model time, separate observations and captures. Six paired Java and JS show/hide events including final dismissal, no navigation Back event. Both images are byte-identical. The three visible history rows fit both layouts. The frame geometry and keyboard metrics establish the change. No visual keyboard parity is established.

| Action | Median ack ms | Median ready ms | Ready samples ms |
|---|---:|---:|---|
| Replace query | 1.210 | 8.525 | 10.194, 5.282, 8.525, 8.483, 8.931 |
| Back to hide inset | 3.037 | 5.911 | 3.688, 6.718, 5.748, 5.911, 7.077 |
| Explicit blur | 0.079 | 6.578 | 8.466, 6.578, 5.856, 6.222, 7.273 |
| Restore focus and inset | 0.082 | 22.512 | 19.686, 20.435, 22.512, 22.780, 23.180 |

### Second Back inside Arena Search

Run `bash android-state/ime.sh` to exercise the keyboard and dialog together. Uses the same Arena revision, local history fixture and hardware as the inset run. [Source extraction](modal-source.py) takes the installed ReactModalHostView.kt close action, OnRequestCloseListener, OnBackPressedCallback and key listener plus ReactModalHostManager.kt request event wiring. The Kotlin compiler builds those blocks verbatim with each app's entire RequestCloseEvent.kt. [Argo input hashes](../.local/android-state/argo.sha256) · [Arena input hashes](../.local/android-state/arena.sha256). The module test verifies that key down does not dispatch, key up consumes Back and Escape, and the registered dispatcher callback targets the supplied surface and view.

Only Arena exercises this integration in the application. Its installed Modal.js runs through the Android branch. The [JS adapter](../arena/modal.mjs) supplies a host View in the existing Yoga surface, React contexts, an identity list resetter, LTR and a private root. [Dialog adapter](Modal.kt.in) supplies key constants, a private dispatcher, activity and dialog interfaces, and a one-view event sink. The event base, surface lookup and empty map are local substitutes. The key path is exercised on demand without a standalone Android window. No AppCompat Dialog, window token, outside-touch dispatch, modal animation, predictive Back gesture or OS IME is present.

The first Back hides the inset. The second sends topRequestClose on the current modal tag through the installed RN renderer and host Fabric event registration. The app supplies no onRequestClose. The response reports consumer=dialog, handled=true, listener=false and conditionMet=false for a request to reach Home. The unchanged query, focus, modal tree and absence of a navigation Back event are asserted. The script finally clears Search and presses Arena's own background-dismiss target. A real Android comparison is still needed to confirm behavior.

[First pass](../.local/matched/android-ime-uabime61/raw.jsonl) · [Repeat](../.local/matched/android-ime-m6cneght/raw.jsonl) · [Kotlin and Fabric trace](../.local/matched/android-ime-m6cneght/trace.json) · [Search capture](../.local/matched/android-ime-m6cneght/hidden.png)

Five cycles in the prebuilt repeat. Scripted JSONL write through parsed response, including the ownership query, excluding model and capture. First Back to zero padding took 3.653, 7.087, 5.857, 6.528 and 6.227 ms, median 6.227 ms. Second Back to the unchanged-state response took 3.824, 0.568, 0.452, 0.451 and 0.470 ms, median 0.470 ms. The second timing measures dispatch with no listener. No Home transition occurred.

## Android text events across two retained apps

Run `bash android-state/text.sh` here with the isolated pair-local Run ready. Argo Settings uses 1dd85ba48ed250626aad988ad9d94e4f1f8be156. Arena Search uses offline guest 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3. [Raw requests and replies](../.local/matched/android-text-2e5b3ssz/raw.jsonl) · [Event order](../.local/matched/android-text-2e5b3ssz/trace.json) · [Before](../.local/matched/android-text-2e5b3ssz/before.png) · [Return](../.local/matched/android-text-2e5b3ssz/return.png) · [Five ASCII replacements and Back cycles](../.local/matched/android-ime-6anqpr37/trace.json).

Both installed React Native revisions compile ReactTextInputTextWatcher, ReactTextChangedEvent, ReactTextSelectionWatcher, SelectionWatcher and ReactTextInputSelectionEvent unchanged on the JVM. Direct checks cover identical replacements, reversed ranges and clearing. With PROBE_ANDROID_STATE and PROBE_ANDROID_IME enabled, Arena routes full replacements from the Rust host to these watchers, the Fabric dispatcher and the extracted TextInput.js change and selection callbacks before the app handles the query. The host supplies the ReactEditText stand-in, event counter, state wrapper, bridge maps, context and dispatcher. AppKit and the existing single-line input adapter supply text and UTF-16 ranges. The inset is scripted. Android View rendering, a system IME, composition, predictive text and Android selection handles remain unverified. Argo serves as the paired foreground destination here.

The driver inserts Rookie 🏀, rejects a split surrogate, replaces oo with é and switches five times. Every background write is rejected. Every return restores Rékie 🏀 and caret offset 2. The two surface captures match byte for byte. A second replacement at the same caret produces no duplicate selection event. Clearing returns the caret to zero. Four changes yield event counts 2, 4, 6, 8. Pinned stale reads and edits fail. Unpinned caret reads and post-edit readbacks drain pending frames and recheck focus.

M5 Pro, 48 GiB, macOS 27.2.1. Persistent Python JSONL write to decoded full reply, excluding model, build and screenshots. Four distinct successful edits took 24.562, 7.614, 7.683 and 6.525 ms, median 7.648 ms, 491–597 bytes. Five warm resumes to Arena focus and inset took 21.163, 17.931, 15.943, 19.621 and 16.686 ms, median 17.931 ms. Resumes to Settings took 25.819, 31.311, 22.175, 23.449 and 22.173 ms, median 23.449 ms. Caret checks were separate requests. Small samples support no tail or stock speed claim.

### Selection without changing text

The current `bash android-state/text.sh` adds a selected range to the earlier caret test. With both Android flags enabled, the persistent device API accepts a UTF-16 start and length for the focused Arena Search editor. Supply an optional `at` frame to reject stale actions.

```json
{"op":"selectRange","app":"arena","target":"search","start":6,"length":2}
```

For Rékie 🏀 this selects the basketball. AppKit sets and reads the range, the field adapter mirrors it, and the installed Android ReactTextSelectionWatcher emits endpoints 6 and 8 through Fabric to the extracted TextInput.js callback. The host rejects ranges splitting composed characters. This is a host constraint. Duplicate selections are suppressed by the Kotlin watcher. The reply uses start and length. An early acknowledgement inside the callback twice allowed a previous render to reset the following edit's caret to 8 instead of 2. Changed selections now acknowledge in a React layout effect after commit, then read back the native range. The regression asserts the full event sequence, including no extra text changes, and verifies the next edit and clear.

[First run](../.local/matched/android-text-fow_xgpl/raw.jsonl) · [Repeat](../.local/matched/android-text-ezbba3gb/raw.jsonl) · [Ordered events](../.local/matched/android-text-ezbba3gb/trace.json) · [Selected](../.local/matched/android-text-ezbba3gb/before.png) · [Five round trips later](../.local/matched/android-text-ezbba3gb/return.png)

Both runs used the revisions, hardware and JSONL timing boundary above. Selecting the emoji took 6.419 and 6.382 ms, median 6.400 ms. Repeating the same selection took 0.968 and 0.896 ms. Collapsing to offset 2 took 5.765 and 5.605 ms. Replies were 564–565 bytes. Two samples per operation are descriptive only. Each pair of captures was byte-identical. The highlight is AppKit. Android selection handles, clipboard menus, touch dragging and system IME behavior remain outside this proof.

### Rejecting obsolete Search updates

Run `PROBE_REPLAY_OLD_TEXT=1 bash android-state/text.sh` here to force the mounted Arena tree to render again after each native text change and before the corresponding JS callback. This deterministic ordering test adds an extra render. Run `bash android-state/text.sh` for the normal path.

For each installed RN revision, counter-source.py extracts the two expression-bodied methods incrementAndGetEventCounter and canUpdateWithEventCount from ReactEditText.kt into a local JVM base class. Direct tests check rejection below the native count, acceptance at and above it, and reset on a new field tag. The host still supplies the field and event plumbing. Arena sends the most recent JS callback count with its editable tag. Rust checks it against Kotlin on each Search paint. The AppKit adapter preserves the native value on an outdated update. The semantic reply reports the native text and marks the frame editorPending so a condition wait continues until React catches up.

The [replay trace](../.local/matched/android-text-kznjc_nr/counter.json) shows rejected counts 0, 2, 4 and 6. The adapter checked the actual text, editor identity and selection before and after each protected paint. UTF-16 lengths were 9, 8, 8 and 0 with collapsed carets at 9, 2, 2 and 0. [Event order](../.local/matched/android-text-kznjc_nr/trace.json) includes five visits to paired Settings. [Before](../.local/matched/android-text-kznjc_nr/before.png) and [return](../.local/matched/android-text-kznjc_nr/return.png) match byte for byte. [Normal execution](../.local/matched/android-text-5yh1q3ba/counter.json) saw no stale updates. The [keyboard and Back regression](../.local/matched/android-ime-vk9o3crb/trace.json) passed separately.

Same machine, pinned app sources and JSONL timing boundary as above. The four distinct edits in [normal order](../.local/matched/android-text-5yh1q3ba/raw.jsonl) took 22.193, 7.159, 7.012 and 6.154 ms. With [forced replay](../.local/matched/android-text-kznjc_nr/raw.jsonl) they took 25.308, 12.547, 11.538 and 10.111 ms. Each case ran once per configuration. These samples do not isolate the cost of the counter check or compare Android OS performance.

### Paired Settings and Arena in one phone

Start a fresh isolated `pair-local` through Argo Runs. From tools/mobile-prototype run
`bash android-state/multi-app.sh` and stop that Run afterwards. This requires this
checkout's cached Android Studio, SDK, dependencies and the local Arena checkout.
Uses the Java Activity peer from 8ea4a58ea in .local/line-activity because the
current Kotlin launcher expects JSON and the Rust host speaks the older line
protocol. The optional peer flag only affects this driver. No emulator or APK.

Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156 uses the generated development
MainActivity, React Android view managers, React Native Screens and Expo UI
Compose on Layoutlib. A host route mounts the app's screens and supplies the
transient Connecting message. Discovery is disabled. A disposable phone types
a loopback address and one-time code through the Android input connection.
The isolated owner checks the unique Android claim and the driver checks the
waiting UI before approval. An encrypted system.info reply is required.
The private key and app state use a private directory under the Run's home.
A failed registration can leave a pending request. The owner fails closed.
Start a clean isolated Run before repeating.

Arena 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3 uses guest Home and the locale
test launch option. The host supplies navigation and motion adapters, no
remote listings or media. The driver picks the center of the visible Language
& Region label and checks both the screen name and the accessible labels,
then verifies Profile and Home on Back. Root Back brings the retained Argo
task forward. The driver rejects touches on inactive windows and verifies
the restored Compose pixels and switch state. Five round trips must emit
22 Arena states, 82 screen callbacks and five Argo visibility cycles.

Both runs use a persistent JSON Lines driver. Argo mirror mode copies the
Android frame into the desktop surface on every commit. On-demand mode skips
that copy and reads the Android window for explicit captures. Compare all
named semantic trees, lifecycle logs, and 18 captures with at most two channel
levels of rounding. The foreground app still draws through Layoutlib. These
are host checks, with Node and a custom Fabric bridge, no system IME,
TalkBack service, SurfaceFlinger, Hermes or device hardware validation.

[Matched replay](../.local/matched/android-argo-compose-7mk53ndo/comparison.json)
on an M5 Pro, 48 GiB, macOS 27.2.1. The same paired test identity ran
[on demand](../.local/matched/android-argo-compose-7mk53ndo/raw.jsonl)
and [mirrored](../.local/matched/android-argo-compose-4qvpqu3p/raw.jsonl).
Warm switch tap to updated tree, 20 samples per mode, median and nearest-rank
p95 in ms, was 56.37 / 65.80 and 84.77 / 92.50 respectively. Median driver
ack was 1.97 and 5.01 ms. Arena observe through tap to observed labels was
334.48 and 334.47 ms over five visits per mode. This includes the driver
and IPC, excludes model inference, and includes trace writes between calls.
One process launch to Settings each, 4778 and 3600 ms, with cached builds
and AOT off. No OS boot phase. Shared machine load varies. One earlier run
lost Arena on its fifth return to Home. A separate toolbar Back crash on
late layout events from a removed Argo screen motivated the regression test.
The comparison includes only completed runs and cannot establish reliability
or a speed advantage over stock devices.
