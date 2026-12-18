# Acceptance checks for matched mobile trials

Last lane check 17 December 2026, 01:02 UTC. These are workload checks. A successful local callback alone does not establish mobile OS behavior. No three-way performance comparison is available.

## Control gates

**Apple iOS Simulator · skipped.** The current Checkout holds Argo Pool 1, iPhone 18 Pro iOS 27.2. The latest simulator.status returned agent input, live streaming and appRun expo. The previous person-input restriction has lifted. The distinct active Runs were expo on 4120, ios-prototype on 4122 and pair-local on 4121. The two Metro candidates share the same device and app.argo.dev identity under [the development variant](../../../apps/universal-app/app.config.ts). The regular [dev command](../../../apps/universal-app/package.json) and [isolated Run](../../../.argo/run.json) both select it.

[appRunOf](../../../packages/engine/src/simulators/play-choice.ts) may return the default Metro when the last candidate is unknown. [Play](../../../packages/engine/src/simulators/play-app.ts#L300) foregrounds the app when connected to the target Metro, otherwise terminates the bundle and reopens it. Neither path supplies a separate data container. [Saved Servers](../../../packages/client/src/features/servers/known-servers.ts) use app storage keys independent of the Metro port. Current input ownership cannot establish that the previous session can be replaced or that its app data is disposable. No inspection of user data, Play, input, reset or Run stop during this check. An independently clean Argo lease with no competing use and an explicitly targeted isolated Run are required before pairing. Arena would also need an isolated, revision-matched launch target.

**Android Emulator · skipped.** No APK output under this Argo checkout's apps/universal-app/android/app/build/outputs/apk. Native Lane f92140209e311c073784f3a64a11ea217d751264 reported no exact Arena checkout lane. The local Android build key 463b7f80af96a334 was absent from the lane cache. The 219683841-byte dev APK in the Gradle output directory cannot be selected with the documented lane commands. Native Lane src/hub.ts lines 729–736 require a lease for launch and lines 1339–1367 select a build before considering an installed app. src/build.ts lines 175–217 try a configured remote on cache miss even with --local, then run Gradle on local fallback. No remote check, build, cache mutation, sideload, lane takeover or account use.

## Common protocol

- Use one unchanged driving agent and identical prompts on each available lane. Record the model identity if exposed. Keep deterministic replay separate. Begin with fresh process and controlled test state. Record cache state, host, OS, viewport, theme, text scale, locale and motion setting.
- Use Argo Universal 1dd85ba48ed250626aad988ad9d94e4f1f8be156, an empty local Server and a new test Device. Enter the loopback test address and code, verify waiting, approve only the expected claim and require authenticated Settings. Open Composer, switch Follow-up suggestions off and verify off after relaunch. Match the logical Server across platforms using only a verified local route. Never record the code or key.
- Use Arena Mobile 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3, guest mode and empty local history. Open Home search, verify focus, type rookie, verify clear appears, clear, then dismiss. Do not submit, access remote listings or transact.
- Use semantic IDs and condition waits. Record when the driver falls back to coordinates or screenshots and separate those samples. Retain initial, changed and returned trees, callback traces, captures, raw times and retry reasons. Run at least three successful repetitions per lane and report all attempts. Compare like routes only. Direct entry into Settings and navigation through a full Sessions screen are different tasks.

## Evidence required per lane

Both device columns refer to these exact cases. Historical controls and separate fixtures do not fill skipped cells. Partial means some checks ran on the host but platform fidelity remains open.

| Check and acceptance condition | Independent host observation | Apple | Android |
| --- | --- | --- | --- |
| Pairing and callbacks. Check approval, authenticated RPC, native change event, JS handler, one storage update and unchanged adjacent controls. | Partial. [Trace](../.local/matched/run-JqE5wZ/trace.jsonl) shows encrypted system.info, ToggleView.onIsOnChange 0, Fabric topIsOnChange and local write. SwiftUI runs on macOS. No complete native channel or Keychain. | Skipped | Skipped |
| Lifecycle. Kill and relaunch without new credentials. Check foreground/background, interruption, restored state and duplicate listeners. | Partial. Fresh process reconnected and restored off. Other transitions untested. | Skipped | Skipped |
| Arena callback and navigation. Verify Home press, SearchHistory focus, controlled text, clear and return without history submission. | Partial. [Live trace](../.local/matched/search-live-l2ouqfyl/results.jsonl) records press and state changes. No populated feed or results. | Skipped | Skipped |
| Accessibility. Compare native roles, names, values, disabled state, focus order, announcements and large text with platform accessibility output. | Untested. Host semantic nodes are a testing interface. A visible nav.wallet translation key remains. | Skipped | Skipped |
| Keyboard. Verify first responder, editing callbacks, caret and selection, paste, IME composition, keyboard inset animation and dismiss/restore. | Partial. Address and code entry plus focused search, type and clear passed. Mac field editing cannot establish mobile keyboard behavior. | Skipped | Skipped |
| Animation and layout. Compare matched light/dark recordings, transition phases, moving backdrop, hit targets, reduced motion and display frame intervals. | Partial. [Search recording](../.local/matched/search-live-l2ouqfyl/flow.mp4) and [switch recording](../.local/matched/run-JqE5wZ/.local/paired.mp4) show visible state changes. Rust paint and capture cadence do not measure display frames. Liquid Glass parity untested here. | Skipped | Skipped |
| Permission states. Verify undetermined → deny → grant → revoke and callbacks on foreground, including denied fallback. | Skipped for matched tasks. Separate camera fixture cannot establish OS consent. | Skipped | Skipped |
| Hardware. Verify deterministic media fixtures separately from real camera, microphone, speaker, USB, wired and Bluetooth route changes. Require explicit consent for passthrough and physical hardware for device-only checks. | Skipped. Local video decoding was a separate gate test. No real device access. | Skipped | Skipped |

## Timing acceptance

Report build separately from fresh-process launch to the first actionable tree. Measure action start through updated semantic response and include request/response bytes, agent service and IPC boundaries. Report nearest-rank p50 and p95 by case, sample count, successes and failures. Preserve full task wall time. Report model time only with direct instrumentation. Measure equivalent process sets for RSS and equivalent presented-frame intervals for animation. Existing [host results](README.md) include scripts and traces. Neither device lane produced equivalent samples.
