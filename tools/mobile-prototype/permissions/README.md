> Written before the port to Kotlin and TypeScript (18 December 2026). The findings stand; commands that name `.py` files, `run.sh --agent`, `device.py` or the Rust host no longer exist. Current use: [README](../README.md).

# Expo camera permission path

Run from tools/mobile-prototype with [the isolated test Server](../PAIRED.md) ready, installed workspace dependencies and Android Studio's bundled Kotlin compiler and JBR.

```sh
bash permissions/build.sh && bash pin.sh python3 permissions/check.py
```

The test launches Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156 using a fresh unpaired test phone directory under the isolated Run. It never enters a ticket, approves a real device, opens OS settings or accesses camera hardware. No Android APK, Gradle resolution, network download or emulator is involved.

## Execution boundary

- [Build inputs and hashes](../.local/permissions/sha256). The installed Expo camera index and ExpoCameraManager.ts execute against the real createPermissionHook and React state updates in PermissionsHook.ts. The [JS adapter](camera.mjs) provides the Expo module lookup, substitutes the camera display, omits PictureRef and runtime camera types, and connects the two permission calls to a persistent local JVM. It replaces CameraViewModule's module registration and uses CAMERA alone, as in the non-Quest branch. The actual CameraViewModule, Android camera, barcode analysis and native permission dialog do not run.
- The unchanged Android PermissionsService.kt, Permissions.java, PermissionsResponse, status and listener types run with RN's installed PermissionAwareActivity and PermissionListener interfaces. Expo manages asked and blocked flags, denial policy, promise resolution and canAskAgain. [TestActivity](Activity.kt) supplies camera-only permission results and rationale. [SharedPreferences](Context.kt) is in memory and starts empty per process. ModuleRegistry, UIManager, Activity, Bundle, Manifest, PackageManager, annotations, AndroidX checks, Kotlin Promise and internal module contracts are narrow host bindings. Intents, settings and other permission requests fail. The Kotlin compiler reports a redundant null guard because the registry guarantees a provider.
- Argo's AddServerScreen chooses the screen. The [earlier full-entry failure](../.local/matched/permissions-9pskrcc2/raw.jsonl) stopped at ScanCamera with `usePageFocused is not a function`. The paired loader now uses Argo's use-shown-page module with compact width and its default focus context. The app still uses the Mac rendering path and iOS-oriented platform shims. The host preview uses generated pixels after a successful decode. Earlier runs used a placeholder and injected text. The driver explicitly refreshes the Expo hook on simulated revocation. OS process death, real Settings return, persisted permissions across installs, VoiceOver and native permission UI are untested.

## Driver and measurements

After building, run `PROBE_PERMISSION_SERVICE=1 PROBE_FIRST_SCREEN=1 bash pin.sh bash run.sh --paired --agent`. Send one JSON object per line. Use the latest frame instead of the example number.

```jsonl
{"op":"launch","until":{"id":"permission","value":"undetermined"}}
{"op":"tap","target":"button.continue","until":{"id":"permission","value":"prompt"}}
{"op":"decision","at":3,"value":"grant","until":{"id":"camera"}}
```

The prompt is an inspectable pending callback. The host accepts grant, deny or block only while it is pending. Revoke requires an existing grant. Duplicate taps, stale answers and direct permission overrides are rejected. The original standalone camera fixture stays available without the flag.

[Trial 1](../.local/matched/permissions-ga18972o/raw.jsonl) · [Trial 2](../.local/matched/permissions-kc8__d8x/raw.jsonl) · [Expo and Argo source trace](../.local/matched/permissions-kc8__d8x/events.json) · [paired Settings regression](../.local/matched/argo-access-zis16pd8/events.json). Apple M5 Pro 48 GiB, macOS 27.2.1. Each action is client wall time to a parsed tree satisfying both permission and screen predicates. Excludes model time, screenshot and the separate decision command when timing Continue. Two runs are insufficient for a tail estimate.

| Action | App outcome | Trial 1 ms | Trial 2 ms |
| --- | --- | ---: | ---: |
| First Continue | Pending decision | 6.594 | 5.510 |
| Deny with rationale | [Retry allowed](../.local/matched/permissions-kc8__d8x/retry.png) | 4.659 | 5.411 |
| Continue | Pending decision | 1.179 | 1.282 |
| Grant | [Scanner mounted](../.local/matched/permissions-kc8__d8x/granted.png) | 1.448 | 1.837 |
| Revoke and refresh | [Retry allowed](../.local/matched/permissions-kc8__d8x/revoked.png) | 2.829 | 2.748 |
| Continue | Pending decision | 1.209 | 1.348 |
| Deny without rationale | [Camera access is off](../.local/matched/permissions-kc8__d8x/blocked.png) | 0.996 | 1.117 |

Retry and revoked images matched the [initial screen](../.local/matched/permissions-kc8__d8x/initial.png) byte for byte. The state tuple distinguishes undetermined from denied. The blocked screen displayed Open Settings, which was never pressed.

## Decoding QR test frames

The [Swift adapter](../swift/Scanner.swift) flattens a locally generated Core Image QR onto a 320 × 320 white bitmap, runs the high accuracy QR detector used by Expo's scanFromURLAsync and passes the resulting features through the installed unchanged expo-camera/ios/Common/BarcodeUtils.swift. Rust sends the mapped result to Argo's mounted ScanCamera callback. AppKit draws the decoded frame. The two invalid payloads cannot pair a device. A blank yields an explicit no-detection response and leaves the previous state alone. This hybrid test excludes Expo image loading, live camera capture, AVFoundation metadata delivery, Android ML Kit, OS dialogs and device permission enforcement.

[Raw samples](../.local/matched/permissions-z90ipc01/raw.jsonl) and [decoder results](../.local/matched/permissions-z90ipc01/events.json) on M5 Pro, 48 GiB, macOS 27.2.1, same Argo revision as above. In one host process, the first blank took 23.105 ms, [upright](../.local/matched/permissions-z90ipc01/qr.png) 15.855 ms and [rotated](../.local/matched/permissions-z90ipc01/rotated.png) 6.049 ms to return. The test asserts the change in corner ordering, both decoded values, the app's updated message and rejection after revocation.

| 20 further alternating frames | Median | Nearest-rank p95 |
| --- | ---: | ---: |
| Driver write through host acceptance observed in Python, ms | 0.900 | 0.963 |
| Swift generation, detection and serialization, ms | 3.644 | 4.226 |
| Driver write through parsed updated semantic state, ms | 5.769 | 6.293 |
| Response bytes | 434 | 434 |

These intervals overlap. p95 is the nineteenth ordered sample in a short correlated run. Screenshots, model dispatch and display presentation are outside the measurements. No matched device comparison.

## Expo CameraView and announcement delivery

The current test goes beyond the earlier direct callback samples. The [build](build.sh) also compiles the installed Expo CameraView.tsx, ExpoCamera.ts and utils/props.ts unchanged. The [adapter](camera.mjs) binds requireNativeView('ExpoCamera') to the Mac preview, uses the existing React JSX runtime and wraps the app callback to count deliveries. Expo applies its own prop conversion and event throttle. The generated QR result is serialized with stable key order because CameraView compares JSON strings. A suppressed event returns suppressed=true without a new frame. Only the permission-service mode runs this path. The original standalone camera demo still substitutes the component.

The [React Native bridge](../lifecycle/bridge.mjs) loads installed AccessibilityInfo.js for the announcement call in scanner mode. It uses iOS Platform, the installed device emitter and a recording NativeAccessibilityManager. Android accessibility, renderer focus events and legacy send are unimplemented here. The trace ends at the request for speech. It cannot establish VoiceOver output, completion, interruption behavior or notification priority.

Both [single-app events](../.local/matched/permissions-048ayj99/events.json) and [switcher events](../.local/matched/permissions-lio9322u/events.json) recorded 24 decodes. Two immediate repeats were suppressed by Expo within its 500 ms window. Each left the semantic tree and frame number unchanged. All 22 delivered codes produced the expected Argo notice and announcement. A separate injected mount failure produced one error announcement. No exact throttle boundary or delayed repeat was measured.

The [first failure capture](../.local/matched/permissions-5d0n4mlo/mount-failure.png) exposed stale QR pixels. The [corrected capture](../.local/matched/permissions-048ayj99/mount-failure.png) clears the preview. The host now reports cameraError and refuses further fixture frames until remount. This is host policy without a matched iOS or Android failure capture.

Same Argo revision and M5 Pro machine as above. Warm scripted request through parsed notice, 20 alternating codes per run, excluding the first two distinct codes, the two repeats and failure. p95 is sample 19 in sorted order. Acknowledgement and wall intervals overlap. The switcher and paired regression ran concurrently with repository verification.

| Local run | Median ack ms | Median wall ms | p95 wall ms | Median response bytes |
| --- | ---: | ---: | ---: | ---: |
| [Direct](../.local/matched/permissions-048ayj99/raw.jsonl) | 0.879 | 4.387 | 5.077 | 453 |
| [After Arena switch](../.local/matched/permissions-lio9322u/raw.jsonl) | 0.895 | 5.060 | 7.889 | 482 |

[Paired Settings and guest Arena regression](../.local/matched/device-m1x8n8em/raw.jsonl) also passed the five switch cycles and Back checks. Timing excludes screen reader delivery, display presentation and model dispatch. The locally generated images and simulated permission decisions exercise application callbacks only.
