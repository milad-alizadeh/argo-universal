# Arena accessibility inspection and activation

Run `python3 benchmarks/accessibility.py` from tools/mobile-prototype with the [guest Arena workspace](../arena/README.md). The offline test uses Arena revision 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3 and installed React Native 0.86.0 on the M5 Pro, 48 GiB, macOS 27.2.1. No Server or system accessibility permission is needed.

The [driver](../device.py) accepts `{"app":"arena","op":"accessibility"}`. Each response contains a frame number and the current control list. At Profile, use the actual returned frame as `at`. The example frame number comes from the first run.

```jsonl
{"app":"arena","op":"activate","label":"Language & Region","at":7,"until":{"id":"screen","value":"LanguageRegionScreen"}}
```

Names must match exactly one current element. Stale frames, hidden apps, transitions, empty labels and disallowed actions fail. The same name identifies a Profile row on one screen and a tappable header title on the next. Replaying the first action after navigation fails the frame check. Frames are scoped to one running app instance.

## Execution boundary

- [Props](../arena/platform.mjs) preserve accessible, role, label, disabled and state on the host's Pressable and TouchableOpacity adapters. [Layout](../arena/scene.mjs) excludes the underlying tree during Search. The active RN screen and Yoga layout supply bounds in host viewport points.
- [Native code](../arena/accessibility.h) compiles the installed ReactCommon/react/renderer/components/view/accessibilityPropsConversions.h (SHA-256 2e7ceceebf63daabae246b88a95766d32769027f4761ccc870882e238df354bf). RN fromString resolves role traits. The host copies selected and disabled into RN AccessibilityState, aggregates text descendants, and maps recognized button roles and editable fields to local AppKit accessibility elements. The name source distinguishes app labels, child text, placeholder and missing labels. IDs come from testID and never supply missing names.
- The agent invokes the local object's accessibilityPerformPress. Rust forwards its action slot to the mounted application's onPress callback. The host limits this to the existing guest actions. A selected locale can be enabled in the app while unavailable to this test. Login and both locale presses were rejected. The menu and Back icons lacked accessible names here. The test enters Profile by test ID and returns from Language via the real title press. This exercises no system gesture.
- The list covers controls only. It is private to the host, without VoiceOver registration, iOS accessibility traversal, Android TalkBack, screen reader focus or general clipping and grouping. AXGroup marks unmapped or absent roles. AppKit and host label aggregation remain substitutes. Paired Argo now has a separate path below.

## Local evidence

[Home](../.local/matched/access-3w03fl75/home.json) · [Profile](../.local/matched/access-3w03fl75/profile.json) · [Language](../.local/matched/access-3w03fl75/language.json) · [Search](../.local/matched/access-3w03fl75/modal.json) · [native and JS callbacks](../.local/matched/access-3w03fl75/callbacks.json). US English was selected and UK English unselected. The Search field was the sole control in the empty modal. The backdrop had accessible=false and the covered Home controls were absent.

[Trial 1](../.local/matched/access-3w03fl75/raw.jsonl) and [trial 2](../.local/matched/access-iwfe27dw/raw.jsonl) passed. Across 12 inspections of different states, median client request through parsed reply was 0.859 ms. The two pushes took 333.424 and 330.591 ms and title presses to return took 334.441 and 338.167 ms. Corresponding Rust enqueue acknowledgements were 0.147, 0.152, 0.315 and 0.144 ms. End-to-end times include the host slide and a settled semantic screen. No model time, screenshot or equivalent stock measure is included. [Switch regression](../.local/matched/device-zp08kjl5/raw.jsonl) and [editor regression](../.local/matched/edit-tccywlgk/raw.jsonl) also passed.

## Paired Argo

Run `bash pin.sh python3 benchmarks/paired-access.py` from tools/mobile-prototype with the [isolated Server and retained test phone](../PAIRED.md). App revision 1dd85ba48ed250626aad988ad9d94e4f1f8be156. The same device commands accept app argo and label Composer or Follow-up suggestions. The picker supports inspection here. Choosing an option uses the separate choose operation.

On this Mac the in-process SwiftUI NSHostingView returned AXUnknown and zero accessible children. [ControlHost](../swift/Disclosure.swift) overrides AppKit accessibility properties directly on the views mounting the unchanged Expo Button, ToggleView and PickerView. Names come from the FieldLink modifier when present or the slots and props. Only Composer is enabled among the Settings rows in this host. Values reflect controlled props. The accessibility press enqueues local mouse events inside the mounted control. Actual Expo events and application state must follow. This is a host binding, with no VoiceOver request, iOS AX query, system event injection or new permission.

[Settings](../.local/matched/argo-access-x9kww5g0/settings.json) · [before](../.local/matched/argo-access-x9kww5g0/before.png) · [changed](../.local/matched/argo-access-x9kww5g0/changed.png) · [restored](../.local/matched/argo-access-x9kww5g0/restored.json) · [reopened](../.local/matched/argo-access-x9kww5g0/reopened.json) · [events](../.local/matched/argo-access-x9kww5g0/events.json) · [samples](../.local/matched/argo-access-x9kww5g0/raw.jsonl). The test required two preference writes, one Expo Button press, two ToggleView callbacks, a real router push and GO_BACK, disabled and stale input rejection, then reopening Settings and verifying the original off state.

On one run, named Composer activation took 457.195 ms to the matching tree and 466.172 ms on relaunch. Switching on took 7.688 ms and restoring off took 3.833 ms. Ack times were 0.392, 0.295, 0.543 and 0.504 ms respectively. These timings include transport and response parsing, excluding the subsequent separate AX reads and screenshots. The first switch attempt [missed the control](../.local/matched/argo-access-dfa8_c2m/raw.jsonl) and the Rust host treated the row as a Compose surface. The switch now targets its fitting width. Surface clicks in unused padding no longer require a Compose peer.

### Occlusion and animation

[Argo](../.local/matched/argo-access-1uz4i069/raw.jsonl) and [Arena](../.local/matched/access-xcbkwvnr/raw.jsonl) previously timed out after eight seconds, including sequential runs. The transition reached WillAppear without continuing. [ProbeClock](../surface.m) now requests the window screen's display link. If no pulse arrives for 1/30 second while animation is active, a main run loop timer samples at nominal 60 Hz until display callbacks resume or the animation ends. It reads the existing Core Animation presentation layer. Clock changes log the window's occlusion status. No display wake, fabricated progress or fixed agent wait.

[Argo repeat](../.local/matched/settings-stack-6og6qxff/repeat.json) and [Arena regression](../.local/matched/access-h8g5gti7/callbacks.json) both used timer fallback. Argo's three measured push and Back cycles produced 19–20 samples per transition. The [push](../.local/matched/settings-stack-6og6qxff/push.png) and [Back](../.local/matched/settings-stack-6og6qxff/back.png) captures show the host surface during the transition. Exclude these runs from display FPS, smoothness and stock comparisons.
