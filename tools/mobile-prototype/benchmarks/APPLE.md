# Stock Apple OS control

17 December 2026 UTC. Apple M5 Pro, 18 cores, 48 GiB, macOS 27.2.1. Apple iPhone 18 Pro Simulator on iOS 27.2. The test ran in separate Argo Session 8074251c-17e7-43c1-91df-b780c1e2ab48 at 1dd85ba48ed250626aad988ad9d94e4f1f8be156. The measured app is Apple's bundled Settings. Argo and Arena have no matched stock runs.

## Stopped device to OS ready

[Raw lease timestamps and redacted status](../.local/matched/apple-reuse/boot.json). At 02:32:43.096, Argo Pool 3 was a stopped spare. Argo simulator.lease started at 02:32:52.402 and returned that same device at 02:32:58.555. Elapsed 6.153 s, n=1. The outer monotonic sample including timer overhead was 6.405342 s. The [lease](../../../packages/engine/src/simulators/simulator-leases.ts#L53) awaits [simctl bootstatus](../../../packages/engine/src/simulators/simctl-host.ts#L180). The independent status observation at 02:33:00.622 showed the device booted. This includes Argo allocation and control overhead. Prior boot history is unknown for the existing spare, so first-ever versus repeat is unresolved. No manual boot, shutdown or reset. No corresponding OS phase exists on the prototype.

## App and input boundaries

The viewer automatically attempted an Argo build after leasing. At 02:33:23.257 status showed failed step build with both Runs stopped. The reported reason is truncated within expo-router/build/react-navigation/core/useDescriptors.js:26:38, with no root exception in the visible tail. This initial attempt ended before app launch. See recovery below. A fresh build is authorized only via leased Play. The original live Expo lease remains separate.

A failed app build originally stopped the runner. [Argo sendInput](../../../packages/engine/src/simulators/simulator-state.ts#L193) checks the active connection and control. The [guard](stock_ui.py) permits this specific failed app phase only for the separate named OS test device with active streaming, current lease, stopped Runs, exact checkout and agent control. Before every action the driver compared the display against a reviewed PNG. Every capture used the leased UDID. No accounts, setting changes or app data were needed.

## Measurement

[First pass](../.local/matched/apple-reuse/initial.jsonl) · [Home](../.local/matched/apple-reuse/home.png) · [Settings](../.local/matched/apple-reuse/settings.png) · [General](../.local/matched/apple-reuse/general.png) · [Back](../.local/matched/apple-reuse/back.png) · [Home again](../.local/matched/apple-reuse/returned.png)

The Argo CLI issued simulator.tap at fractional coordinates and simulator.home to return. Argo uses its [IDB companion](../../../packages/engine/src/simulators/idb-companion.ts#L139). Monotonic acknowledgement includes CLI spawn, Argo, input and response parsing. Screenshot inspection uses xcrun simctl io screenshot and includes writing a PNG. No accessibility tree was obtained. The end-to-end interval starts before issuing the input command and ends when the matching PNG is saved. It includes fresh lease and ownership checks before capture. It bounds the time to the changed state from above. The residual includes guard calls and runner overhead, and cannot be subtracted to estimate render time. Human/model review time is outside these intervals.

The first Settings tap after boot has unknown process status. Later opens follow Home and are warm foreground requests with no forced termination. Neither establishes cold launch of a matched application. Compare with [independent host memory](RESIDENT.md) and [host action protocol](MENU.md) only for methodology. No speed ratio is supported.

## Timed outcomes

The [recomputed report](../.local/matched/apple-reuse/originals/report.md) uses 25 full-resolution captures and two timing logs. The [SHA-256 manifest](../.local/matched/apple-reuse/originals/sha256) covers those 27 inputs. To verify and replay the comparison offline from `tools/mobile-prototype`, run

```sh
archive=.local/matched/apple-reuse/originals
(cd "$archive" && shasum -a 256 -c sha256) &&
  python3 benchmarks/stock_report.py "$archive"
```

[Warm records](../.local/matched/apple-reuse/warm.jsonl). The [offline comparison](stock_report.py) checks all starting and ending images against the reviewed states, excluding the status bar. Rounds 2 and 3 followed the initial round. For each input both timing columns start just before Argo CLI invocation. Samples are too few for a reliable tail estimate.

| Round | Input | Ack ms | Guard and other ms | PNG ms | To verified PNG ms |
| --- | --- | ---: | ---: | ---: | ---: |
| 1 | Open Settings | 1492.13 | 4744.59 | 502.78 | 6739.50 |
| 1 | General | 753.82 | 4191.78 | 425.19 | 5370.79 |
| 1 | Back | 1008.62 | 6479.67 | 478.12 | 7966.41 |
| 1 | Home | 1263.84 | 5868.88 | 475.42 | 7608.14 |
| 2 | Open Settings | 680.22 | 3084.38 | 395.79 | 4160.39 |
| 2 | General | 649.71 | 4315.09 | 413.06 | 5377.85 |
| 2 | Back | 829.61 | 6584.12 | 632.06 | 8045.79 |
| 2 | Home | 687.07 | 3500.50 | 462.40 | 4649.97 |
| 3 | Open Settings | 1195.94 | 6809.51 | 397.72 | 8403.16 |
| 3 | General | 1043.92 | 3114.49 | 389.76 | 4548.17 |
| 3 | Back | 653.18 | 2953.25 | 392.66 | 3999.09 |
| 3 | Home | 626.87 | 3028.70 | 458.76 | 4114.32 |

Screenshot inspection took 440.75 ms median across 25 captures. The maximum was 632.06 ms.

Warm foreground request (n=2) took 938.08 ms median to acknowledge and 6281.78 ms median to a verified PNG.

General (n=3) took 753.82 ms median to acknowledge and 5370.79 ms median to a verified PNG.

Back (n=3) took 829.61 ms median to acknowledge and 7966.41 ms median to a verified PNG.

Home (n=3) took 687.07 ms median to acknowledge and 4649.97 ms median to a verified PNG.

### Keyboard and remaining gates

[Search trial](../.local/matched/apple-reuse/search.jsonl) · [First-use keyboard prompt](../.local/matched/apple-reuse/search.png). The separate keyboard trial opened Settings again and tapped Search. Acknowledgement took 644.47 ms and the focused field was captured after 4021.04 ms, including 378.31 ms for the PNG. The keyboard showed a first-use tutorial. The driver stopped before Continue or typing. That extra Settings opening is outside the two warm navigation rounds.

Android needs the verified test lane and matching local artifact described in [stock prerequisites](STOCK.md).

## Development client recovery

The isolated checkout recovered dependencies offline, including the cached QuickCrypto OpenSSL framework. After a SwiftPM sandbox failure, leased Play used the local workspace and existing Pods. The build step started at 02:48:02 UTC. Xcode reported success by 02:51:04. This interval includes compilation and cannot measure launch. The installed app.argo.dev reached [Add a Server](../.local/matched/stock-argo/first.png). At 02:53:50 neither isolated Metro inspector (4110 or 4111) showed that client. Expo run:ios --no-bundler defaults to port 8081. Play still indicated building. The initial capture has unverified JS provenance and no pairing input.

The independent host ran `bash pin.sh python3 benchmarks/first-screen.py` with new test storage. [One trace](../.local/matched/unpaired-io9zu5fh/trace.jsonl) shows 372.987 ms to [Add a Server](../.local/matched/unpaired-io9zu5fh/first.png), then 0.125 ms to acknowledge Enter code instead and 3.565 ms to [Enter code](../.local/matched/unpaired-io9zu5fh/enter.png) semantics. Screenshots followed separately. The host lacks the camera icon and centered mobile layout, and uses different type and button styling. [Paired host controls](DISCLOSURE.md) are separate.

### Repeated host trial

Five sequential new processes, with repository verification running concurrently. Each request uses a persistent pipe within that trial. Separate surface PNG requests follow each state. All times in ms. The tap acknowledgement measures the host acceptance timestamp from the caller's monotonic start. The last state time includes the reply to the caller. No model or screenshot time is included in the tap interval.

| Trace | Add a Server ready | First PNG | Tap ack | Enter code ready | Second PNG |
| --- | ---: | ---: | ---: | ---: | ---: |
| [1](../.local/matched/unpaired-9ecypdtg/trace.jsonl) | 671.585 | 58.090 | 0.205 | 6.808 | 13.108 |
| [2](../.local/matched/unpaired-cbncmty6/trace.jsonl) | 599.204 | 11.694 | 0.169 | 4.379 | 13.366 |
| [3](../.local/matched/unpaired-n5tg3aut/trace.jsonl) | 494.750 | 29.207 | 0.735 | 5.772 | 12.250 |
| [4](../.local/matched/unpaired-8xztt1j7/trace.jsonl) | 382.479 | 15.458 | 0.114 | 3.880 | 12.640 |
| [5](../.local/matched/unpaired-sj_7b1fh/trace.jsonl) | 405.300 | 12.688 | 0.124 | 3.837 | 12.196 |
| Median | 494.750 | 15.458 | 0.169 | 4.379 | 12.640 |

### Android recheck

At 02:56:06 UTC the matched driver found six uncertain lanes and zero assigned to Arena 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3. Native Lane lacks builds/463b7f80af96a334/app-dev-debug.apk. A 219683841-byte Gradle output exists outside the selectable cache. Its provenance is unverified. No retrieval, build, boot or device action.

## Verified isolated Metro

The worker matched the installed executable against this checkout's local build and used leased Play with a verification-only build command. The verified Metro on port 4112 connected in 10.093 s (one Play operation, includes control and development setup, Expo menu still covering the app). This was a reconnect to a different Metro. The [Play clock](../.local/matched/stock-argo/play.json) also records an upper bound of 17.244 s to the first capture and 34.134 s to Add a Server after dismissing the developer menu, including review and guard time. Process-cold to usable UI remains unmeasured. See [the updated host input trial](FOCUS.md).

[Driver](../.local/matched/stock-argo/driver.py) · [Input samples](../.local/matched/stock-argo/trials.jsonl) · [Add a Server](../.local/matched/stock-argo/1797476368429841000-enter-code-instead-before.png) · [Enter code](../.local/matched/stock-argo/1797476373898693000-enter-code-instead-after.png) · [Address field](../.local/matched/stock-argo/1797476415147837000-address-after.png)

One trial per action. The stock driver timed Argo CLI invocation to acknowledgement, then through lease, checkout, Metro and ownership checks and screenshot completion. Each row excludes earlier starting image validation and later model review. A capture time alone cannot establish task success.

| iOS input | Ack ms | Through PNG ms | PNG alone ms |
| --- | ---: | ---: | ---: |
| Close Expo menu | 588.823 | 4156.546 | 375.378 |
| Enter code instead | 595.879 | 4214.186 | 380.309 |
| Tap Address | 586.379 | 4154.895 | 375.500 |
| Type address (failed, lost last two digits) | 577.891 | 4167.185 | 399.431 |
| Append missing digits | 589.363 | 4255.242 | 368.408 |
| Tap Code | 585.258 | 4108.078 | 381.306 |

The first address command returned accepted despite incomplete text. [Corrected value](../.local/matched/stock-argo/1797476450084062000-suffix-after.png) passed visual review. Model inspection and retry decisions occurred between commands. No single successful full-string iOS latency was established.

The host reran with the same address using targeted input and an exact value predicate. No keyboard visibility or automatic focus assertion. Run from tools/mobile-prototype with the isolated test Run active.

```sh
bash pin.sh bash -ec 'for n in 1 2 3 4 5; do python3 benchmarks/first-screen.py; done'
```

| Trial | Process ms | Enter ack ms | Enter state ms | Type ack ms | Type state ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| [1](../.local/matched/unpaired-exa6v264/trace.jsonl) | 548.051 | 0.181 | 4.745 | 11.157 | 22.165 |
| [2](../.local/matched/unpaired-nmnkqcp4/trace.jsonl) | 454.549 | 0.169 | 4.094 | 9.274 | 20.157 |
| [3](../.local/matched/unpaired-m6nzqq43/trace.jsonl) | 441.710 | 0.130 | 4.307 | 9.127 | 19.865 |
| [4](../.local/matched/unpaired-a0pv5be2/trace.jsonl) | 401.752 | 0.118 | 3.868 | 8.765 | 18.385 |
| [5](../.local/matched/unpaired-p_c1n6w0/trace.jsonl) | 378.822 | 0.121 | 3.658 | 8.776 | 18.446 |
| Median | 441.710 | 0.130 | 4.094 | 9.127 | 19.865 |

### Pairing boundary

[Code focus retry](../.local/matched/stock-argo/1797476512782786000-focus-third-code-box-after.png). Code boxes overlap the header. Tap Code, tap outside Address (592.257 ms ack, 4137.356 ms to PNG), and tap third box (615.483 ms ack, 4131.843 ms to PNG) failed to establish code focus. Automatic approval review rejected tapping the Address keyboard Return key due to possible submission. No ticket was entered. No stock paired Settings result.
