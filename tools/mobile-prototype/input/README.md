# Native input boundary

This is a narrow, local compatibility experiment. [Matched checks](../benchmarks/ACCEPTANCE.md) remain open. No speed comparison is justified.

## Build and execution

The [Peach white paper](https://peachsim.com/why#compiler) describes recompiling mobile sources against compatible framework interfaces, including selector dispatch. Its [execution architecture](https://peachsim.com/docs/peach/architecture) separates application state, input and composition. The transferable part tested here is keeping the same framework call sites and observing the native callbacks. Clang builds the installed Objective-C++ files for macOS arm64. The Rust executable uses the system Objective-C runtime, local framework classes and a C interface. There is no Wasm toolchain, mobile SDK runtime, complete Fabric mount, independent render server or Peach code in this test.

Run `bash input/check.sh` from tools/mobile-prototype. It builds fresh test binaries for both installed revisions, checks [exact callback order](expected.txt) and prints SHA-256 for each source. [Argo events](../.local/check-argo/events) · [Arena events](../.local/check-arena/events). The expectations are local invariants. Neither trace is a reference OS oracle.

| Installed source in Libraries/Text/TextInput | Argo Universal 1dd85ba, RN 0.88.1 | Arena Mobile 9c9ad6c, RN 0.86.0 |
| --- | --- | --- |
| Singleline/RCTUITextField.mm | da7463775e3bacc270fd8c4a8d5c2543ccce7db409bb4247593b3fa4c4d078ef | 385dcbb4ffd260ae208044f48ac31441ae04175962b3e2be25ce449851ece71a |
| RCTBackedTextInputDelegateAdapter.mm | 03effd5e5deabf3437a943352167a7ffb8e6ed8e29445501a995e3a4a29fdddb | 03effd5e5deabf3437a943352167a7ffb8e6ed8e29445501a995e3a4a29fdddb |

[Build](build.sh) resolves the real installed headers via private include paths. Both translation units are unchanged. The subclass initializes its own delegate and notification observer, creates its attributed placeholder and handles programmatic selection updates. [The framework subset](field.m) stores attributed text, uses UTF-16 ranges, dispatches zero-argument control actions to weak targets, and passes focus and replacement requests through the installed delegate. Only the delegate's change callback queues a string for Rust. The native test edits a string containing a surrogate pair, rejects an out-of-bounds edit, and ensures controlled updates and unmounted edits produce no extra changes.

## Boundaries

- [AppKit bridge](../surface.m) supplies pixels, native editor and whole-value replacements for Argo's address and Arena's query. The six code digits take another path. The search field acquires first responder on mount. Editing begins for the address on input. Removal triggers end editing. General focus transfer, keyboard windows, autocorrection, marked text, paste, dictation, drag, menu, return submission, accessibility services and selection handles are unsupported. The host accepts only restricted ASCII strings over the agent API. UTF-16 tests run directly against the framework.
- The host sink replaces RCTTextInputComponentView. Its editing policy accepts in-bounds changes. No JSI event emitter, native event counter reconciliation or real OS input service runs. The local UIKit header contains declaration-only surfaces for unused paths. The utility headers supply a fixed 2× rounding function, a forward declaration and an empty unused category import. macOS platform macros exclude iOS-only shortcut code. These stubs cannot be counted as supported APIs.
- [Arena navigation](../arena/README.md) executes JS navigation, a limited native screen state and Yoga. RNSScreen.mm still requires the wider UIKit view controller hierarchy. Argo routing, Expo switch, Kotlin control experiment, Liquid Glass and simulated camera checks have distinct [limitations](../README.md). They do not establish platform navigation, animation, accessibility or permission fidelity. No Android native input equivalent has been implemented.
- Compare against isolated platform builds before accepting behavior. Collect matched callbacks, selection and accessibility focus, keyboard insets, foreground/background events, denial and revocation on the same app revision. Physical hardware is necessary to validate sensor capture and real audio or USB routing. No device passthrough was enabled.

## Arena Search editing across app switches

Run `bash pin.sh python3 benchmarks/edit.py` from tools/mobile-prototype with the [two-app prerequisites](../benchmarks/DEVICE.md). The test opens paired Argo Settings and offline guest Arena, taps Search, edits a local query, switches to Argo, checks that hidden input is rejected, returns to Arena, edits again, clears and dismisses. No query is submitted to a service.

With Arena Search mounted and focused, send one JSON object per line to [device.py](../device.py). Offsets and lengths count UTF-16 code units. The following sequence assumes an empty field.

```jsonl
{"app":"arena","op":"edit","target":"search","start":0,"length":0,"text":"Rookie 🏀"}
{"app":"arena","op":"edit","target":"search","start":1,"length":2,"text":"é"}
{"app":"arena","op":"selection","target":"search"}
```

The response includes the semantic tree and `selection` as [location, length]. Send `at` with the current frame to reject stale edits. The editor accepts single-line printable edits and emoji joiners up to a resulting length of 120 UTF-16 units. It rejects no-op replacements, out-of-bounds ranges, split surrogate pairs and boundaries inside an existing composed character. The latter is a host policy. The existing type operation still replaces the whole value.

[First run](../.local/matched/edit-hx_38sq0/raw.jsonl) · [repeat](../.local/matched/edit-i91oz8q8/raw.jsonl) · [callback order](../.local/matched/edit-i91oz8q8/events.json) · [before](../.local/matched/edit-i91oz8q8/before.png) · [returned](../.local/matched/edit-i91oz8q8/returned.png) · [corrected](../.local/matched/edit-i91oz8q8/edited.png). Two complete passes on the same M5 Pro and pinned revisions as the two-app run. Images matched within each before/return pair. The first implementation [lost caret agreement](../.local/matched/edit-1nx4wpcj/raw.jsonl) on a replacement. Selecting the intended range before insert fixed it. A [second failure](../.local/matched/edit-1irho022/raw.jsonl) exposed that the host stole keyboard focus on Clear. The Arena surface now leaves the responder with the editor until unmount.

The wall clock covers the persistent client request through response parsing. Edit waits for the new query from Arena's controlled SearchBox and checks AppKit first responder, text and selection against the installed RN field. Ack is the Rust dispatch marker received by the adapter. The read-only selection operation checks the editor again. Timing excludes model, screenshots and compilation. Edits include different inserts, replacements and deletions. Nearest-rank p95 is the maximum given these small counts.

| Operation | n | Median ack ms | Median response ms | p95 response ms | Median reply bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Range edit | 12 | 0.722 | 6.697 | 17.479 | 454 |
| Selection read | 10 | — | 0.430 | 1.463 | 424 |

AppKit supplies the field editor and visible caret. A private sink delivers the exact range to the compiled React Native field and delegate adapter. The app receives onChangeText via the host bridge. This checks a local responder and RN callback sequence. Mobile keyboard geometry, IME composition, accessibility focus, arbitrary touch selection, Android editing and stock comparison remain open.

## Address through Expo SwiftUI

With the isolated local Server ready, run from tools/mobile-prototype.

```sh
PROBE_EXPO_ADDRESS=1 bash pin.sh python3 benchmarks/first-screen.py
```

The opt-in path changes the Address editor and enables framework focus registration for both fields. The original smoke test without the flag retains its RN-backed address substitute. Code uses the existing RN field and delegate in both cases. The new path loads Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156 TypeCodeView, AddressField, field-text.ios.tsx, code-field.tsx, installed @expo/ui 58.0.22 TextField/index.tsx and keyboard hook. The [build](../swift/build.sh) compiles the unchanged Expo ios/TextFieldView.swift, SHA-256 38489d3129dd69c37c9bff8dfbda4e586a64f9aa1c25e382dcd24fa5c933e867. Its macOS branch uses StatefulSelectableTextField, @FocusState and SwiftUI.TextSelection.

The [JS binding](address.mjs) handles one plain, enabled URL field. FieldGroup, VStack, RowTitle, alignment and modifiers still have host bindings. JS native state is a one-cell adapter without worklets. The first measurements below predate Expo host registration. The current focus checks are described at the end. [Swift](../swift/Address.swift) supplies observable state, event dispatch and NSHostingView. Custom placeholders, secure input, vertical fields and keyboard traits are outside this proof. The surrounding page and boxes retain the AppKit renderer. Address typing uses the window field editor's insertText. The semantic value comes from Argo's controlled form render. The actual installed ReactFabric renderer receives topTextChange and topFocusChange.

The JSONL return action requires a focused Address, accepts a frame guard and sends key code 36 down and up only to the prototype window. A SwiftUI onSubmit observer reports receipt. Argo's AddressField supplies no submit action. The observed result was unchanged address, focus retained and empty Code. The driver explicitly refocused Code and typed 23. It never pressed Connect or entered a ticket. Return does not establish focus transfer or safe submission on stock iOS. The observer itself may influence default handling.

[Address](../.local/matched/unpaired-igwmhbiy/address.png) · [Return](../.local/matched/unpaired-igwmhbiy/return.png) · [Two digits](../.local/matched/unpaired-igwmhbiy/digits.png) · [Callback order](../.local/matched/unpaired-igwmhbiy/events.txt). Early runs reported focus based solely on the Code cursor and hit stale frames entering Address and returning to Code. The agent now waits for agreement with the native Expo focus callback. An intermediate conflicting pair reports changing.

### Local measurements

Five separate processes per series, fresh isolated phone directories, prebuilt host, M5 Pro 48 GiB macOS 27.2.1. [Before wake-ups](../.local/matched/address-return/initial.json) median Address entry and Return were 100.309 and 123.511 ms. [Posting an event on callback](../.local/matched/address-return/wake.json) brought them to 8.619 and 5.855 ms. [Final controlled-value samples](../.local/matched/address-return/controlled.json) below include every raw request result for the measured operations. Median ack is Rust dispatch observed by the Python pipe reader. Wall starts before writing the request and ends after parsing its semantic response. Launch includes process creation and build checks. Return waits for the observer and reads existing state. Typing Code includes two actions and reports the last ack. No model calls, screenshot time, OS boot, first installation, display presentation or stock speed comparison. At five samples nearest-rank p95 is simply the maximum.

| Operation | Median ack ms | Median wall ms | Max ms |
| --- | ---: | ---: | ---: |
| Launch to Add a Server | — | 410.356 | 475.454 |
| Enter code instead | 0.131 | 15.500 | 17.984 |
| Focus Address | 0.148 | 14.806 | 15.771 |
| Insert 127.0.0.1:4101 | 4.529 | 7.821 | 8.811 |
| Return | 3.796 | 5.323 | 15.966 |
| Focus Code | 0.657 | 4.558 | 5.291 |
| Type two digits | 2.589 | 3.985 | 4.676 |

[Default smoke test](../.local/matched/unpaired-wdrem5wb/trace.jsonl) and [paired Settings and Arena switch regression](../.local/matched/device-cqevkmgo/raw.jsonl) also passed. The latter includes a rebuild of the Mac Arena host on first open, so exclude that launch from warm comparisons.

## Framework keyboard focus

The same PROBE_EXPO_ADDRESS command now runs [the ownership case](../benchmarks/keyboard_case.py) after the initial Return and two digits. The [compiler](../lifecycle/compile.mjs) transforms installed React Native TextInputState.js, Keyboard.js and dismissKeyboard.js without changing the sources. Their hashes are in [the local manifest](../.local/lifecycle/sha256). Expo UI's keyboard/index.tsx, textInputState.ts and interop.ts register the hosted Address with the same state object as Code. The [host bindings](ownership.mjs) supply a Fabric InputHost ref, the native field methods, a Code registration callback, the iOS command endpoint, node handle lookup, and TextInput.State copies. The full React Native TextInput component, native Expo Host, layout animation and Android command endpoints remain outside this path.

The direct JSONL agent accepts three operations. Use the current frame number with at to reject a stale action.

- keyboard reads currentlyFocusedInput and isTextInput for each field. It reports softKeyboard as unsupported. The recording NativeKeyboardObserver accepts listener registrations through RN NativeEventEmitter. There is no OS keyboard frame, visibility notification, predictive text, input method or inset. reportedVisible=false and metrics=null reflect the absence of notifications.
- dismissKeyboard calls React Native Keyboard.dismiss. Expo's installed controller routes a hosted blur to the field's ref. Code uses RN's single-line command route through the compiled field delegate. The agent waits for the semantic focus change and reads the framework owner again in the same request.
- restoreKeyboard calls TextInputState.focusTextInput on the unfocused host. Expo remembers the last focused field. A newly mounted host with no such field returns an explicit error. No restore command is synthesized for it.

[Raw responses and times](../.local/matched/keyboard-series.json) · [callback trace](../.local/matched/unpaired-2nlpheqb/ownership.txt) · [restored editor](../.local/matched/unpaired-2nlpheqb/restored.png) · [after leaving the form](../.local/matched/unpaired-2nlpheqb/removed.png). The framework reported both fields registered on the form, both unregistered on Add a Server, then Code focused on re-entry. An extra restore after the last dismissal tests form removal. Duplicate dismiss and stale restore failed explicitly. No Connect action or stock input.

| Warm request | Count | Median ms | Nearest-rank p95 ms | Median response bytes |
| --- | ---: | ---: | ---: | ---: |
| Framework inspection | 85 | 0.307 | 1.688 | 189 |
| Restore Address | 25 | 5.032 | 14.300 | 781 |
| Dismiss Address | 25 | 4.380 | 9.451 | 772 |

Five prebuilt process launches with fresh unpaired test directories. Same M5 Pro and Argo revision as above. Pool the five consecutive Address cycles per process and all explicit keyboard reads. Samples within each process are correlated. Timing runs from the scripted driver's write through parsing the response. Actions include preflight, native dispatch, the callback, a semantic frame and the second framework read. Excludes model dispatch, screens, launch and the separate inspection calls. No claims about mobile OS performance or screen reader focus.

[Original unpaired smoke test](../.local/matched/unpaired-g1i1qg43/trace.jsonl) and [paired Argo plus Arena regression](../.local/matched/device-jz_7c9yc/raw.jsonl) passed separately. The latter includes a Mac host rebuild during Arena launch.

## iOS keyboard notification replay across two processes

Run from tools/mobile-prototype with both pinned local source trees available.

```sh
PROBE_KEYBOARD_FRAMES=1 bash pin.sh python3 benchmarks/two-editors.py
```

Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156 uses local unpaired Enter Code and Address. Arena 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3 uses guest Home and Search. Neither sends a pairing request. Each build now compiles its own unchanged React/CoreModules/RCTKeyboardObserver.mm (SHA-256 f10d0dd5620178031be22f5c66ce38428318df3390de70c9647fff3c5497d2a4). Rust watches committed focus and scene visibility. [Notification adapter](../lifecycle/Keyboard.inc) posts to Foundation. The RN observer subscribes, converts coordinates, parses durations and emits events. The host forwards JSON over the existing pipe to RCTDeviceEventEmitter. RN Keyboard.js owns isVisible and metrics. The agent labels this frame-replay. Without the flag softKeyboard remains unsupported.

The compatibility layer supplies notification names, a full-window identity conversion, CGRectValue wrapper, a live bridge marker, manual observer startup, and an event sink in place of TurboModule construction. The 393 by 760 viewport, 300 point occlusion, event order, locality and curve 7 are fixture choices. The 250 ms animation duration is payload metadata. Events run immediately. No onscreen keys, moving insets, system IME, actual UIKit or Android keyboard, or OS timing is tested. Arena still binds KeyboardAvoidingView to View. [Search](../.local/matched/editors-10tlr830/search.png) and [Address](../.local/matched/editors-10tlr830/address.png) match the [default run](../.local/matched/editors-23gktarc/raw.jsonl) byte for byte.

Two initial runs failed at Search with stale frame after a listener caused another commit. A read retry worked but needed 17 extra requests in Arena. Only keyboard inspection now accepts a latest stamp. The agent checks explicit frame constraints before and after reading. Stale inspection and dismissal are negative tests. Actions still need the current generation.

[First final run](../.local/matched/editors-bqg9cnk5/raw.jsonl) and [repeat](../.local/matched/editors-10tlr830/raw.jsonl) passed on M5 Pro, 48 GiB, macOS 27.2.1. Each checked 100 [Argo notifications](../.local/matched/editors-10tlr830/argo.json) and 88 [Arena notifications](../.local/matched/editors-10tlr830/arena.json), including frame changes, dismissal, restoration, and background switches. Assertions cover payloads, JS visibility and metrics, retained selection and return captures. Each median below covers five successful warm calls per process from request write to parsed response including focus and keyboard readback. No model, launch, screen capture or OS animation time. No stock comparison.

| App | Dismiss median ms by run | Restore median ms by run |
|---|---|---|
| Argo | 3.844, 3.887 | 8.461, 8.509 |
| Arena | 10.275, 10.336 | 14.551, 14.819 |

## Arena Search History with keyboard avoidance

From tools/mobile-prototype run

```sh
PROBE_HISTORY=1 PROBE_KEYBOARD_FRAMES=1 bash pin.sh python3 benchmarks/two-editors.py
```

This extends the preceding replay on the same M5 Pro and pinned app revisions. Arena's replay path now runs its installed React Native KeyboardAvoidingView.js (SHA-256 09560bc21b94e8c6bb3c2e5b055250e86edd117a406db140ebbc719c494b1693) and composeStyles.js. The default path still binds KeyboardAvoidingView to View. Arena's SearchHistory/index.tsx selects padding. A View binding marks the one observed container. Yoga reports the parent-relative frame, Rust forwards changes to ReactFabric's topLayout handler, then the RN component handles keyboardWillShow and keyboardWillHide. The host records configureNext requests. Animated interpolation and cross-fade accessibility preferences are unsupported.

The keyboardInset node reports computed bottom padding, last child screen Y and last child height in points. With focus, the last child is the list wrapper. [Initial trace](../.local/matched/editors-62n6ljuu/raw.jsonl) shows its bounds changing from Y 118, height 642 to Y 118, height 342 with a 300 point replay inset. The first foreground check read the old layout too early. The driver now requires both focus and computed padding on entry and checks padding after switching and restoring. Blur unmounts the history wrapper, so the last child then describes the search box.

The history flag seeds three invented terms into the process-local StorageService map. Arena's SearchHistoryService, Redux slice, hook, SearchHistoryList.tsx, SearchHistoryListItem.tsx and icon sources run unchanged. FlatList uses a bounded adapter for up to three rows that calls the app's own renderItem and keyExtractor. No virtualization or scrolling. The agent can remove a fixture entry. Selection and remote search submission are excluded. Modal, safe area and touch bindings remain hosted, ScreenHeader is omitted, and AppKit renders the output. The run checks in-process storage writes and retention across remounting the list, with no durable storage claim.

[Before](../.local/matched/editors-qiyl2j4t/search.png) · [After](../.local/matched/editors-qiyl2j4t/deleted.png) · [Restored](../.local/matched/editors-qiyl2j4t/deleted-return.png) · [Callback and storage trace](../.local/matched/editors-qiyl2j4t/arena.json). Removing basketball left rookie and local. The last delete target moved from Y 228 to 178. The query and UTF-16 caret survived. Captures match across three independent runs within each state. [Empty history](../.local/matched/editors-y8b1bnnm/raw.jsonl) and [replay disabled](../.local/matched/editors-h6274x82/raw.jsonl) also passed.

| Agent operation | [Run 1](../.local/matched/editors-qiyl2j4t/raw.jsonl) ms | [Run 2](../.local/matched/editors-11ptt2h1/raw.jsonl) ms | [Run 3](../.local/matched/editors-4abs1q33/raw.jsonl) ms | Median ms | Response bytes |
|---|---:|---:|---:|---:|---:|
| First Search tap through focused layout | 138.790 | 137.538 | 138.605 | 138.605 | 692 |
| Warm middle-row delete through revised tree | 3.125 | 3.064 | 2.993 | 3.064 | 689 |

Each sample runs from scripted JSONL write through parsing the full semantic response in a fresh two-app test. Launch, model dispatch, subsequent screenshots and storage-log assertions are separate. No p95 estimate from three runs. This checks a Mac-hosted RN layout and event path with replay geometry. Stock-device behavior and visual parity remain unverified.
