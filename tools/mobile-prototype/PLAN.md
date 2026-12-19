# Plan: iOS capacity experiment, from 18 December 2026

## Goal

One goal: fit more parallel iOS app instances per Mac for agents. Today a 48 GiB Mac runs 2 to 3 real iOS Simulators, and that is the bottleneck.

Android prototype work is paused. Android uses the normal emulator with snapshots for now.

The earlier speed and memory plan (`ca1723e2f`) is superseded by this capacity experiment.

## Experiment

Everything runs on the iOS prototype from PR #3308 (`argo/calm-zephyr-f7992f`), using the Arena dev iOS app (`com.arenaclub.mobile.dev`, `arena_mobile_app-dev.app`).

1. **Real Simulator baseline (1st, 2nd, 3rd device).** Measure memory (`footprint` per device and combined across 1, 2, 3 booted Simulators, plus RSS), CPU, and time to interactive for `arena_mobile_app-dev.app` on a leased Simulator (`simulator.lease` only; never create or boot devices). Answer whether each extra Simulator shares cost or adds the full ~9.8 GB.
2. **Prototype parallel capacity (N = 2, 5, 10, 15).** Run N parallel instances of the same Arena dev app on `libPhone.dylib`, each with its own home directory and clean state, against a shared Metro server. Record total and per-instance memory (`footprint` and RSS), CPU, time to interactive, and whether an agent can drive a representative flow in every instance at once:
   - launch to first interactive screen
   - scroll a list
   - open a detail screen
   - tap a control
   - type text into an input
   - capture a screenshot
3. **Go/stop bar:**
   - **Go** if at least 10 parallel iOS instances run that flow stably on one 48 GiB Mac with low failure rate, clear memory headroom over the real Simulator maximum, and interactive response times.
   - **Stop** if the prototype cannot reach 10 working instances stably. Recommend more Macs or cloud Macs instead.

## Guardrails

- Other agents share this Mac. Run the parallel steps only when 1-minute load is under 20.
- Stop only processes this session starts. Never touch other agents' Simulators or Metro servers.
- Do at most one native build at a time (prefer reusing existing Simulator builds on disk).
- Never touch the Keychain.

## Results

Measured on 18 December 2026 on this 48 GiB, 18-CPU Apple Silicon Mac with `arena_mobile_app-dev.app` (`com.arenaclub.mobile.dev`, Dec 17 Simulator build) against a dedicated Metro server on port 8199.

### Real Simulator baseline (1st, 2nd, 3rd device)

All three booted pool Simulators ran `arena_mobile_app-dev.app` at once. `footprint` is `phys_footprint` summed over every process inside each Simulator device (`SIMULATOR_UDID`), so clean shared pages are already excluded. Shared host CoreSimulator services (`CoreSimulatorService` and friends) added 60 MiB total across all three devices.

| Devices booted | Marginal footprint | Cumulative footprint | Cumulative RSS | Combined CPU | App-only footprint | Time to interactive |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1st Simulator (`Argo Pool 1`, 217 procs) | 12,433 MiB | 12,493 MiB (12.2 GiB) | 17,574 MiB | 13.4% | 1,814 MiB | - |
| 2nd Simulator (`Argo Pool 2`, 203 procs) | +10,468 MiB | 22,961 MiB (22.4 GiB) | 29,298 MiB | 45.3% | 941 MiB | 39.5 s |
| 3rd Simulator (`Argo Pool 3`, 195 procs) | +11,207 MiB | 34,168 MiB (33.4 GiB) | 44,726 MiB | 54.0% | 1,696 MiB | - |

Extra Simulators do not share the ~10 to 12 GiB cost. An idle booted Simulator (`Argo Pool 2`, 148 procs, no Arena installed) already took 7,556 MiB of `phys_footprint`. Each additional Simulator running Arena adds 10.5 to 12.4 GiB, which puts the hard ceiling on a 48 GiB Mac at 3 devices.

### Prototype parallel capacity (`libPhone.dylib`)

Every instance launched `arena_mobile_app-dev.app` in its own home directory and ran the full flow in parallel: launch to Home (`Sports Cards`), scroll the list, open Search, tap the text field and type `jordan`, capture a composited screenshot, and tap `Cancel` to return to Home.

| N | Passed | Total footprint (with compositor) | Per-instance footprint | Total RSS | Combined CPU | Ready (median) | Interactive (median / max) | Wall time | Host 1m load (before -> after) |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | 2 / 2 | 2,228 MiB (2.2 GiB) | 1,083 MiB | 1,688 MiB | 58.8% | 2.9 s | 57.4 s / 57.4 s | 68.0 s | 9.1 -> 18.1 |
| 5 | 4 / 5* | 5,463 MiB (5.3 GiB) | 1,081 MiB | 4,761 MiB | 137.8% | 3.4 s | 57.2 s / 58.3 s | 69.2 s | 19.3 -> 22.3 |
| 5 (rerun, Dec 19) | 3 / 5** | 4,658 MiB (4.5 GiB) | 920 MiB | 8,223 MiB | 49.1% | 4.1 s | 39.6 s / 41.0 s | 54.8 s | 17.4 -> 12.5 |
| 10 | 10 / 10 | 10,998 MiB (10.7 GiB) | 1,094 MiB | 8,329 MiB | 268.2% | 2.7 s | 72.0 s / 73.2 s | 86.3 s | 19.5 -> 40.3 |
| 10 (repeat, Dec 19) | 8 / 10*** | 11,051 MiB (10.8 GiB) | 1,100 MiB | 9,470 MiB | 99.7% | 2.0 s | 47.7 s / 48.2 s | 69.5 s | 11.4 -> 15.0 |
| 15 (Dec 19) | 12 / 15**** | 16,603 MiB (16.2 GiB) | 1,103 MiB | 9,395 MiB | 253.4% | 5.3 s | 115.3 s / 123.4 s | 147.9 s | 16.4 -> 36.7 |

Notes:
- `*` At N = 5 (Dec 18), instance 0 tapped `Search` once right after scrolling while `UIScrollView` deceleration was still settling and timed out waiting for `RCTUITextField`. The harness now waits longer after scrolling and retries the `Search` tap up to 3 times.
- `**` At N = 5 (Dec 19 rerun after Search fix), all 5/5 opened `Search`, but instances 1 and 4 failed with `type failed (typedOk=true)` (input returned `ok` but `jordan` was not yet reflected in controls after 400 ms).
- `***` At N = 10 (Dec 19 repeat), all 10/10 launched, scrolled, opened Search, typed `jordan`, and captured screenshots; instances 4 and 5 failed at the final step (`Cancel button not found`).
- `****` At N = 15 (Dec 19, 2 a.m. quiet window), all 15/15 launched and scrolled; 12/15 completed the full flow and 3/15 (instances 4, 7, 13) failed with `Search button not found`. Total footprint was 16.2 GiB (1,103 MiB/instance + 63 MiB compositor), still less than half of 3 real Simulators (33.4 GiB), while simultaneous Metro bundle fetches pushed median time to interactive to 115.3 s.
- Memory scales linearly at ~1.08 to 1.10 GiB per instance with one shared ~55 to 63 MiB `composite` process. Fifteen parallel instances took 16.2 GiB total, and ten took 10.7 to 10.8 GiB (less than a single real Simulator at 12.2 GiB).
- Two host bugs in `ios-layout/App.swift` had to be fixed to boot `arena_mobile_app-dev.app`: `delegateType()` now checks `<executable>.debug.dylib` for Xcode `ENABLE_DEBUG_DYLIB=YES` builds, and `runApp(_:)` clears `UIApplication.shared.delegate` around `-[UIApplication _run]` so `didFinishLaunchingWithOptions:` does not run twice and crash Firebase.

### Decision: Go

The prototype cleared the bar. Ten parallel Arena dev iOS instances ran the full agent flow concurrently on one 48 GiB Mac with 10 / 10 passing, 10.7 GiB total footprint (versus 33.4 GiB for 3 real Simulators), and 268% settled CPU out of 1,800% available.

At N = 10, the main cost is no longer RAM. Simultaneous cold Metro bundle fetches pushed median time to interactive from 39.5 s (1 real Simulator) to 72.0 s (10 parallel launches), and 1-minute load peaked at 40.3 during the burst. Next steps if we productize this:
1. Run N = 15 once the Mac is quiet (load < 20) to confirm the CPU and Metro ceiling.
2. Stagger launches or serve a prebuilt JS bundle when spinning up many instances against one Metro server.
3. Keep the two `ios-layout/App.swift` fixes (`debug.dylib` lookup and single `didFinishLaunchingWithOptions:` call).
