# Host foreground and background

From tools/mobile-prototype, use prebuilt hosts, the running paired test Server described in [PAIRED](../PAIRED.md) and the [Arena workspace](../arena/README.md). Run `python3 benchmarks/roundtrip.py 7` for alternating launches, visibility transitions, inspection, navigation, native input and callback checks. The initial build is excluded. The persistent agent accepts `{"op":"background"}` after paired Settings or guest Home is ready. Use `{"op":"foreground","until":{"id":"button.composer","enabled":true}}` or the Arena equivalent with id `button.homescreen-searchboxbutton`. Inspection and input are rejected while hidden.

## What ran

- On the main thread [surface.m](../surface.m) orders the host NSWindow out or brings it forward. The compatibility scene changes application state, posts Foundation notifications and checks window visibility. [State.mm](State.mm) validates the native state getter. Only agent-initiated window changes are handled.
- [build.sh](build.sh) compiles each app's own unedited React Native React/CoreModules/RCTAppState.mm and header. It transpiles installed AppState.js, NativeEventEmitter.js, RCTDeviceEventEmitter.js and EventEmitter.js with the app's Babel plugins. [Argo hashes](../.local/lifecycle/sha256) and [Arena hashes](../arena/.local/lifecycle/sha256) differ. The native module chooses inactive, background and active and suppresses duplicate events. The Rust event pipe transports the emitted strings to the JS device emitter. [bridge.mjs](bridge.mjs) verifies AppState.currentState after each dispatch.
- Argo invokes its actual useNotificationForeground hook and signalAppForeground on the Connection returned by openConnection. [Paired host](../paired.mjs) wires these together in place of the full AppServerListeners component and waits for a fresh encrypted system.info query over the existing loopback test channel. The socket stayed open in these trials. No device suspension or reconnection after loss was exercised. The host supplies Platform.OS ios, stored loopback address only and no Bonjour.
- Arena's actual App.tsx listener calls the existing offline service boundary. The host logs span end and analytics flush without sending anything. The guest session check returns false locally. The separate foreground analytics hooks remain disabled.
- The native module has a small private specification, event sink and constant bridge, without TurboModule registration. The startup value comes from native getConstants. The JS bridge answers its initial read from that value, uses a fixed observer instead of listener-count activation, and omits Systrace instrumentation. Rendering uses the existing AppKit paths and the last React tree repainted after return. This is a retained process, without an iOS scene manager, Android activity, OS scheduler, memory pressure, natural screen locking, task switcher, display presentation fence or background service implementation.

## Measured results

[Raw samples](../.local/matched/roundtrip-odvrn21p/samples.jsonl) · [Argo callbacks](../.local/matched/roundtrip-odvrn21p/argo-1.json) · [Arena callbacks](../.local/matched/roundtrip-odvrn21p/arena-1.json) · [Navigation trace](../.local/matched/roundtrip-odvrn21p/transition-1.json)

Same local M5 Pro and revisions as [the earlier input series](../benchmarks/INPUT.md). Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156 and Arena 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3. Seven fresh processes per app, one background and return per process. OS caches uncontrolled. Client wall time starts before spawning the driver or sending the request. Ack is receipt of Rust's post-dispatch marker at the adapter. The second interval ends at the client after parsing a full matching semantic response and checking a new paint. Payloads exclude screenshots. Four inspections per screen per process read cached trees. Model time and shell tool dispatch are excluded. Nearest-rank p95 is the largest observation for seven trials. No claim of an equivalent stock workload.

| Step | n | Median ack ms | Median response ms | p95 response ms |
| --- | ---: | ---: | ---: | ---: |
| argo launch | 7 | — | 497.995 | 589.288 |
| argo background | 7 | 4.772 | 7.197 | 8.65 |
| argo foreground | 7 | 3.178 | 7.192 | 18.216 |
| argo inspect Settings | 28 | — | 0.076 | 0.127 |
| argo Composer | 7 | 0.167 | 42.217 | 47.153 |
| argo inspect Composer | 28 | — | 0.067 | 0.164 |
| argo toggle true | 7 | 0.517 | 8.293 | 8.849 |
| argo toggle false | 7 | 0.306 | 4.851 | 5.277 |
| arena launch | 7 | — | 851.782 | 930.298 |
| arena background | 7 | 3.235 | 5.041 | 8.136 |
| arena foreground | 7 | 1.459 | 4.315 | 8.273 |
| arena inspect Home | 28 | — | 0.043 | 0.087 |
| arena push API | 7 | 0.115 | 341.705 | 345.5 |
| arena inspect Language | 28 | — | 0.055 | 0.097 |
| arena Back | 7 | 0.113 | 331.856 | 332.099 |
| arena open Search | 7 | 1.194 | 134.931 | 137.71 |
| arena type rookie | 7 | 8.645 | 15.684 | 20.076 |
| arena clear | 7 | 4.039 | 7.731 | 10.859 |
| arena dismiss | 7 | 0.298 | 2.875 | 4.098 |

## Independent live checks

The dedicated worker verified the paired Argo [before](../.local/matched/scene-21om4wxo/argo-before.png) and [after](../.local/matched/scene-21om4wxo/argo-after.png) surfaces, [state and subsequent Composer tap](../.local/matched/scene-21om4wxo/argo.jsonl), Arena guest [before](../.local/matched/scene-21om4wxo/arena-before.png) and [after](../.local/matched/scene-21om4wxo/arena-after.png) surfaces and [state and subsequent Search tap](../.local/matched/scene-21om4wxo/arena.jsonl). Each pair matched byte for byte. While hidden, inspection returned an error with no tree. The active Argo Settings list has only Composer enabled. Arena's Home feed has no remote inventory. These captures compare each host with itself.

Run `python3 benchmarks/scene.py` from tools/mobile-prototype with the same setup and existing capture access. This additionally checks three consecutive return cycles within one process per app and one subsequent tap. [Repeated Argo evidence](../.local/matched/scene-1_sjkquh/argo.jsonl) and [repeated Arena evidence](../.local/matched/scene-1_sjkquh/arena.jsonl) include native and JS state sequences.
