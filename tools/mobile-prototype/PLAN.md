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
| 10 | 10 / 10 | 10,998 MiB (10.7 GiB) | 1,094 MiB | 8,329 MiB | 268.2% | 2.7 s | 72.0 s / 73.2 s | 86.3 s | 19.5 -> 40.3 |
| 15 | Deferred** | est. ~16.5 GiB | ~1,094 MiB | - | - | - | - | - | host load stayed 25 to 38 |

Notes:
- `*` At N = 5, instance 0 tapped `Search` once right after scrolling while `UIScrollView` deceleration was still settling and timed out waiting for `RCTUITextField`. The harness now waits longer after scrolling and retries the `Search` tap up to 3 times. The N = 5 table row comes from the run before that change. N = 10 ran with the change and passed 10 / 10, but N = 5 has not been re-run.
- `**` N = 15 was not run because shared-Mac 1-minute load stayed between 25 and 38 from other agents after N = 10, above the `< 20` guardrail.
- Memory scales linearly at ~1.09 GiB per instance with one shared 60 MiB `composite` process. Ten parallel instances took 10.7 GiB total, less than a single real Simulator (12.2 GiB).
- Two host bugs in `ios-layout/App.swift` had to be fixed to boot `arena_mobile_app-dev.app`: `delegateType()` now checks `<executable>.debug.dylib` for Xcode `ENABLE_DEBUG_DYLIB=YES` builds, and `runApp(_:)` clears `UIApplication.shared.delegate` around `-[UIApplication _run]` so `didFinishLaunchingWithOptions:` does not run twice and crash Firebase.

### Decision: Go

The prototype cleared the bar. Ten parallel Arena dev iOS instances ran the full agent flow concurrently on one 48 GiB Mac with 10 / 10 passing, 10.7 GiB total footprint (versus 33.4 GiB for 3 real Simulators), and 268% settled CPU out of 1,800% available.

At N = 10, the main cost is no longer RAM. Simultaneous cold Metro bundle fetches pushed median time to interactive from 39.5 s (1 real Simulator) to 72.0 s (10 parallel launches), and 1-minute load peaked at 40.3 during the burst. Next steps if we productize this:
1. Run N = 15 once the Mac is quiet (load < 20) to confirm the CPU and Metro ceiling.
2. Stagger launches or serve a prebuilt JS bundle when spinning up many instances against one Metro server.
3. Keep the two `ios-layout/App.swift` fixes (`debug.dylib` lookup and single `didFinishLaunchingWithOptions:` call).
