# Stock control measurements

[Later stopped-device lease, stock iOS taps and screenshots](APPLE.md) · [Current process memory](RESIDENT.md)

17 December 2026, 01:35–01:38 UTC. Apple M5 Pro, 18 cores, 48 GiB, arm64 macOS 27.2.1. The test worker used only existing local services. Argo checkout 1dd85ba48ed250626aad988ad9d94e4f1f8be156, Arena Mobile checkout 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3, Native Lane f92140209e311c073784f3a64a11ea217d751264. These identify checkouts. The revision and data state of any registered binary remain unverified.

## Observed

[Seven read-only rounds](../.local/matched/stock-js_12x9d/metadata.jsonl) used one already-live iPhone 18 Pro on iOS 27.2. Each round checked Simulator status, confirmed the existing Argo lease and used that UDID for one simctl bootstatus call without -b. Each returned success and explicitly reported already booted. Each round also measured the local Android lane status query. All six Android records were uncertain every time. No exact checkout had an Android lane.

| Operation | n | Median ms | p95 ms | Meaning |
| --- | ---: | ---: | ---: | --- |
| Argo CLI simulator.status | 7 | 1908.232 | 2152.997 | Session metadata, agent input and live stream |
| Argo CLI simulator.lease | 7 | 2573.115 | 3606.528 | Reconfirm existing lease |
| xcrun simctl bootstatus | 7 | 212.390 | 355.215 | Query already-booted state only |
| lane status --json | 7 | 534.189 | 717.820 | Native Lane registry query only |

The [seven Argo registration checks](../.local/matched/stock-qp_or0a0/metadata.jsonl) all succeeded. Median 140.584 ms, p95 157.187 ms for xcrun simctl get_app_container on app.argo.dev with selector app. Each sample confirmed the lease separately before timing the query. This timed the registration lookup with stdout discarded.

The [bundle-only preflight](../.local/matched/stock-o6_wmlx8/metadata.jsonl) confirmed app.argo.dev registered (exit 0). com.arenaclub.mobile.dev returned not found (exit 2). Each check used the existing lease, the exact bundle ID and the app selector. No app files or data containers were opened and no returned paths were retained.

Each measurement uses Python's monotonic clock from subprocess creation through command exit, including CLI startup, local IPC and output collection. Argo checks, simctl and Native Lane are separate commands. Values exclude agent reasoning, shell tool dispatch, JSON parsing and writing results. There was no model iteration between samples in a series. No isolated inference measurement is available. Nearest-rank p95 is the maximum of seven. Differences in CLI behavior, loading and work performed preclude speed ratios.

## Unmeasured

- **Boot.** No new boot, first-ever initialization, repeat shutdown-to-ready, Android cold boot, snapshot restore or Quick Boot. Existing-lease checks cannot estimate these. A disposable authorized stock lane starting in each documented state, with boot permission and snapshots distinguished, is needed.
- **Apple app and UI.** The live stream remained on expo. The isolated ios-prototype candidate uses the same app.argo.dev identity. [Play](../../../packages/engine/src/simulators/play-app.ts#L300) can terminate an app connected to another Metro. No Play, foregrounding, screenshots, accessibility queries, IDB actions, key entry, permission changes or resets were made. An independent clean lease and isolated app storage are needed. A separate Argo Checkout gets its own lease subject to pool capacity. Arena also needs an existing compatible binary and isolated guest launch target.
- **Android readiness.** Native Lane src/cli.ts exposes status and doctor for session and ownership checks. Its src/hub.ts doctor checks process identity. The OS-ready check in src/android.ts waitBooted runs adb -s on an identified runtime to query sys.boot_completed during provisioning. No documented ownership-independent OS query was found. No ADB or uncertain device was touched. A verified, authorized running Android lane and serial are required. The Arena checkout's exact Native Lane APK cache key was absent on the preceding availability check. The regular lane up path risks remote access even with --local, followed by compilation. No acquisition was attempted.
- **Workloads.** No stock process-cold launch, warm foreground to identical content, inspect, input dispatch-to-acknowledgement, input-to-updated-tree, keyboard, task time, RSS or frames. Once isolated, follow the [same acceptance tasks](ACCEPTANCE.md). Record process start or foreground request through the first matching semantic tree, then separate command return from the next verified state. Compare only matched controls. The independent host has no corresponding stock data here.

## Repeat

Use [stock.py](stock.py) from tools/mobile-prototype only with an existing live agent-controlled Argo lease in this Checkout. Confirm the Session and selected UDID from simulator.status. The script stops on a changed lease, non-live viewer or other input holder. It requires the Argo CLI and the local Native Lane checkout. It writes redacted JSONL under a fresh .local/matched directory per command.

```sh
python3 benchmarks/stock.py "$SESSION_ID" "$LEASED_UDID" 7
python3 benchmarks/stock.py "$SESSION_ID" "$LEASED_UDID" bundles
python3 benchmarks/stock.py "$SESSION_ID" "$LEASED_UDID" argo
```

## Independent lease trial

A separate Session 8074251c-17e7-43c1-91df-b780c1e2ab48 at Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156 started with Expo stopped and no lease at 01:38:52.568 UTC. Its only lease request began at 01:39:04.221 and was refused at 01:41:08.131755. The Session measured 124.162179083 s including observation overhead. Argo reported three Simulators in use and a cap of three. At 01:41:09.667 there was still no assigned device. This is a queue refusal, excluded from every boot and launch statistic.

Allow a different occupying Session or Run to finish and release its lease. Keep the original live expo Session intact. Then a separate same-revision test Session can request its own Argo lease. Require a known stopped device for a cold boot sample, distinguish initial provisioning from reuse, and measure an already-running lease separately. The [scoped stock UI runner](stock_ui.py) is bound to that disposable Session and must be reviewed for a replacement Session. Its guard tests used local test data. No taps were issued.

For Android a clean authorized Native Lane for the exact Arena checkout with an identified standard emulator serial is needed for an OS-only baseline. To run Arena, provide a locally registered build for key 463b7f80af96a334 or authorize a separate local build through a lane configuration that cannot fetch remotely. No artifact was fetched. The [independent host samples](INPUT.md) have no matched stock app denominator.

## 02:02 UTC refresh

The dedicated driver collected [five more stock rounds](../.local/matched/stock-v0p5cuyb/metadata.jsonl) on the same machine. Median / nearest-rank p95 in ms (n=5, p95 is the maximum) for Argo status 681.520 / 897.757, existing lease 1060.933 / 1131.541, already-booted iOS 27.2 bootstatus 127.631 / 163.685 and Android lane metadata 215.374 / 263.989. Three Apple leases occupied. One of seven Android entries active on another checkout and revision, six uncertain. No stock UI timing. No new device access.

### Independent host rerun

[Raw samples](../.local/matched/roundtrip-ysnnms6p/samples.jsonl) and separate untimed [Settings](../.local/matched/roundtrip-ysnnms6p/settings.png) and [Composer](../.local/matched/roundtrip-ysnnms6p/composer.png) captures. Same revisions as above. See [protocol](INPUT.md) for clocks and driver. Run python3 benchmarks/roundtrip.py 5. Five fresh processes per app with existing test state, each followed by one background and foreground cycle verified against native lifecycle callbacks and the same semantic tree. No OS boot or model dispatch. Each inspection group contains four consecutive reads per trial. Five passes each. Nearest-rank p95 at five trials is the slowest trial.

Argo now loads SettingsListScreen, useConnectionState and useNavigate from the checkout. The host still selects Settings after reconnection and adapts SettingsPages to AppKit buttons. Only Composer is enabled. The app calls router.navigate and the prototype handles that one destination. Theme, text size and notifications are unavailable. The initial experiment failed the stale frame guard as counts arrived. The host now awaits project.list, agent.list and plugin.list over the encrypted test connection before first Settings render. The test checks the three zero counts and one router call. Arena push is a navigation API request, Back is a host tap. These measurements establish neither mobile visual parity nor a speed comparison.

| Host step | n | Ack median ms | Ack p95 ms | State median ms | State p95 ms | Median response bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| argo launch | 5 | — | — | 444.974 | 535.77 | 675 |
| argo background | 5 | 2.904 | 13.071 | 5.12 | 16.303 | 85 |
| argo foreground | 5 | 3.937 | 6.532 | 7.945 | 11.986 | 722 |
| argo inspect Settings | 20 | — | — | 0.044 | 0.07 | 670.0 |
| argo Composer | 5 | 0.089 | 0.112 | 38.205 | 44.175 | 766 |
| argo inspect Composer | 20 | — | — | 0.079 | 0.131 | 730.0 |
| argo toggle true | 5 | 0.71 | 0.847 | 7.641 | 7.861 | 763 |
| argo toggle false | 5 | 0.2 | 0.243 | 3.458 | 4.231 | 764 |
| arena launch | 5 | — | — | 778.665 | 791.795 | 572 |
| arena background | 5 | 3.24 | 4.104 | 5.032 | 5.611 | 85 |
| arena foreground | 5 | 0.9 | 5.661 | 4.117 | 8.449 | 618 |
| arena inspect Home | 20 | — | — | 0.03 | 0.051 | 566.0 |
| arena push API | 5 | 0.087 | 0.179 | 341.29 | 342.01 | 258 |
| arena inspect Language | 20 | — | — | 0.035 | 0.057 | 221.0 |
| arena Back | 5 | 0.127 | 0.21 | 332.127 | 332.616 | 604 |
| arena open Search | 5 | 1.508 | 1.904 | 132.215 | 132.736 | 305 |
| arena type rookie | 5 | 7.376 | 7.653 | 13.768 | 14.667 | 393 |
| arena clear | 5 | 2.764 | 3.152 | 5.902 | 6.086 | 303 |
| arena dismiss | 5 | 0.334 | 0.682 | 2.682 | 2.824 | 603 |
