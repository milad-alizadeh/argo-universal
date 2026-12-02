# VoiceGlow performance

## Shared launch contract

- Pass the iOS launch argument `-ArgoVoiceGlowBenchmark resting|silent|speaking`.
- Pass the Android Activity string extra `--es ArgoVoiceGlowBenchmark resting|silent|speaking`.
- With no recognised argument, boot the regular App and use the real Conversation's levels. In benchmark mode, open the same full-screen fixture on all branches, with the frosted Composer at the bottom, no keyboard, no Server and no live call.
- Expose the launch mode once through `ArgoConversationLevels.benchmarkMode()`. Reserve peer ID `-1` for the candidate’s benchmark `start` and `stop`. The native renderer can consume the readings directly. Skia subscribes from its native primitive and writes to a Reanimated SharedValue. The fixture uses the same VoiceGlow props on all branches. The fixture lives in `apps/universal-app/src/lib/voice-glow-benchmark.native.tsx`. Start sampling only after the active renderer mounts. Resting omits the renderer entirely and keeps the source stopped. Silent and Speaking keep the renderer active and publish raw input/output pairs every 100 ms, starting at sample zero. Silent publishes (0, 0). Speaking publishes (0, 0.5 + 0.4 × sin(2π × 0.7 × n/10)). Use a monotonic clock and skip overdue steps rather than replaying them in a burst. Stop and reset the source when the fixture unmounts.
- Replace the WebRTC reading at the native emission point. Publish to the same native consumer that receives real readings on VoiceGlowKit and Compose, and the same UI worklet and SharedValue on Skia. All renderers use max(input, output). Keep per-reading work off the RN JS thread.

## Run protocol

Use the same Release build configuration, fixture, Appearance, display scale and refresh setting on both builds for a platform. Pin the exact revisions and record the Simulator model/runtime, Android AVD/system image, host and any physical-device OS versions. Run one heavy job at a time. Record `uptime` before every build and before and after each capture. Require all three load averages below 40 at both capture boundaries and discard captures with known interference.

Run three blocks per device. Each block covers both variants in Resting, Silent and Speaking, with a fresh process per state. Alternate which variant runs first and rotate state order between blocks. Start the 30 s steady-state interval after at least five seconds of fixture warm-up. Use a separate cold trace per active state with `ARGO_VOICE_GLOW_TRACE=cold`. The App launch flag `-ArgoVoiceGlowColdMount` (iOS) or Activity extra `--ez ArgoVoiceGlowColdMount true` (Android) leaves the card in place while the profiler attaches. After 12 seconds the fixture emits `ArgoVoiceGlowMount` immediately before requesting the mount. Measure to the first presented frame attributable to the glow and keep launch time separate. Reject a cold trace if it missed the marker or cannot identify presentation of the glow. Confirm the first visible drawing in an independent recording rather than running the recorder during steady-state traces. Keep native/Skia Resting samples even when both drawings are absent.

Use `tools/benchmarks/voice-glow-capture.sh` once per cell repetition. Set `ARGO_VOICE_GLOW_TRACE=threads` for a separate scheduler capture with the same settings. Save stdout, stderr and traces outside the checkout. Verify the fixture and state before accepting a capture.

- On iOS, export Animation Hitches frame durations and hitch counts from the trace. Use a separate Time Profiler capture for main-thread work and the RN JS thread, and report sampling resolution. The Simulator harness saves cumulative process CPU time and RSS in KiB just before and after recording, with monotonic timestamps. Divide the CPU-time delta by the actual sampling interval. This interval includes recorder startup and teardown. Report the interval and use the ending RSS for the Resting comparison. Check that the system actually exposes the target and records frames.
- On Android, use gfxinfo framestats and the aggregate jank counters. The framestats ring buffer can wrap in 30 s, so the harness schedules snapshots against a monotonic clock, with the final dump requested at 30 seconds. Deduplicate rows by window and intended vsync timestamp. Use the final cumulative counters for frame count and jank, and compare them with the captured rows to audit coverage. Run `python3 tools/benchmarks/voice-glow-gfxinfo.py CAPTURE_DIR` to calculate frame percentiles and retain the counters. Frame time here is HWUI completion minus intended vsync, which differs from iOS presentation and only supports comparisons within Android. Pair with a separate Perfetto scheduler capture for UI and RN JS running time and app CPU. Check SurfaceFlinger FrameTimeline for actual cadence and missed presentations, because the Skia texture producer can stall without increasing HWUI’s jank count. Record GPU slices only if the target exposes them. Use CPU time divided by elapsed time, with 100% equal to one core.
- Report per-run frame p50/p95/p99, frame count and jank count/rate, UI work per frame and RN JS thread activity, CPU, resident memory and cold mount. Report memory deltas against the same build/device/block's Resting run. Mark missing counters as unavailable. A resting screen may produce few frames. Report its sample count and avoid assigning zero frame time to an empty trace.
- A Simulator or Emulator can compare host-observed behavior under matched conditions. Its GPU timings and energy do not represent phone hardware. Keep physical-device rows separate.

Compare paired Skia-minus-native deltas within each block, by platform and state. Report each raw value and the median and min–max across the three runs. Use the observed repeatability of each renderer and baseline to contextualise the delta. A consistently worse tail or jank rate warrants investigation even if medians are close. With three repeats, overlapping ranges alone are insufficient evidence of equivalence. If the noise could hide a meaningful regression, leave the comparison inconclusive.

## Earlier results on unmatched builds

Skia built successfully in Release from `ee82ca575` on an 18-core Apple M5 Pro with 48 GiB of memory, running macOS 27.2.1 (26B131). The iOS target was an iPhone 17 Pro Simulator on iOS 27.2 (24B8117). Android used the Pixel 10 Pro profile with the API 37 Google Play ARM64 image, revision 7, at 60 Hz. The emulator selected software GLES (ANGLE) and Vulkan (Lavapipe). Both fixtures used dark appearance. Neither physical phone was reachable for capture.

Android Compose at the relayed `241e9c3d8` uses Expo 58.0 and React Native 0.88.0. The Skia build uses Expo 58.1 and React Native 0.88.1 from #2828. These results compare the two pinned Release builds on the same Emulator. A follow-up on matching framework versions and physical hardware is outstanding.

The first Skia Android block was repeated on the same Emulator boot as Compose because the original Resting run had 53,468 KiB of swap PSS. One Speaking frame run was discarded after an APK switch reported `LaunchState: UNKNOWN`. The retry launched cold and captured the expected fixture.

### Android steady state

Cells show median (min–max) over three 30 s runs. Frame time is HWUI completion latency. Presented-frame counts used for UI CPU per frame come from the separate Perfetto trace.

| Renderer and state | p50 (ms) | p95 (ms) | p99 (ms) | HWUI frames | Jank (%) | App CPU (%) | UI ms/present | RSS delta (MiB) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Skia Resting | — | — | — | 0.00 (0.00–0.00) | — | 1.60 (1.51–1.62) | — | — |
| Compose Resting | — | — | — | 0.00 (0.00–0.00) | — | 1.67 (1.50–1.69) | — | — |
| Skia Silent | 167.00 (151.26–167.13) | 268.30 (268.29–268.95) | 301.60 (284.59–307.59) | 173.00 (170.00–173.00) | 100.00 (100.00–100.00) | 65.11 (65.07–66.47) | 116.70 (113.86–119.84) | 25.92 (25.29–28.23) |
| Compose Silent | 58.79 (57.50–58.92) | 72.56 (72.19–74.05) | 83.74 (79.99–100.92) | 1466.00 (1464.00–1489.00) | 22.58 (21.22–22.75) | 52.38 (51.26–55.02) | 0.66 (0.64–0.66) | 12.66 (12.02–16.98) |
| Skia Speaking | 368.40 (368.29–383.60) | 418.39 (418.37–435.23) | 484.87 (450.75–535.28) | 80.00 (79.00–81.00) | 100.00 (100.00–100.00) | 67.46 (67.02–67.92) | 260.65 (249.30–269.66) | 27.80 (27.05–28.29) |
| Compose Speaking | 92.38 (89.13–94.63) | 119.90 (117.69–122.18) | 143.75 (135.70–149.10) | 926.00 (918.00–954.00) | 85.31 (82.39–85.40) | 57.13 (56.43–57.60) | 0.79 (0.79–0.83) | 11.88 (10.46–13.68) |

| State | Paired Skia−Compose p50 delta (ms) | Paired p95 delta (ms) | Paired p99 delta (ms) | Paired jank delta (percentage points) |
| --- | --- | --- | --- | --- |
| Silent | 108.21 (92.34–109.63) | 195.73 (194.90–196.11) | 206.66 (204.60–217.86) | 77.42 (77.25–78.78) |
| Speaking | 279.27 (275.91–288.97) | 300.68 (298.49–313.05) | 349.17 (301.65–391.53) | 14.69 (14.60–17.61) |

### Android raw runs

| Renderer / state / run | Frame samples / HWUI rendered | Janky frames | p50 / p95 / p99 (ms) | SF presents / late | App CPU (%) | Main CPU (ms) | RN JS CPU (ms) | RSS (KiB) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| skia/resting/1 | 0 / 0 | 0 | — / — / — | 0 / 0 | 1.60 | 470.53 | 0.00 | 302876 |
| skia/resting/2 | 0 / 0 | 0 | — / — / — | 0 / 0 | 1.51 | 445.85 | 0.00 | 302300 |
| skia/resting/3 | 0 / 0 | 0 | — / — / — | 0 / 0 | 1.62 | 477.63 | 0.00 | 304240 |
| skia/silent/1 | 173 / 173 | 173 | 151.26 / 268.95 / 301.60 | 169 / 169 | 65.07 | 19242.11 | 0.00 | 328768 |
| skia/silent/2 | 170 / 170 | 170 | 167.13 / 268.29 / 284.59 | 164 / 164 | 66.47 | 19653.75 | 0.00 | 328844 |
| skia/silent/3 | 172 / 173 | 173 | 167.00 / 268.30 / 307.59 | 165 / 165 | 65.11 | 19256.25 | 0.00 | 333144 |
| skia/speaking/1 | 79 / 79 | 79 | 383.60 / 435.23 / 535.28 | 77 / 77 | 67.46 | 20070.36 | 0.00 | 331848 |
| skia/speaking/2 | 80 / 80 | 80 | 368.40 / 418.39 / 484.87 | 75 / 75 | 67.92 | 20224.76 | 0.00 | 330768 |
| skia/speaking/3 | 81 / 81 | 81 | 368.29 / 418.37 / 450.75 | 80 / 80 | 67.02 | 19943.79 | 0.00 | 331940 |
| compose/resting/1 | 0 / 0 | 0 | — / — / — | 0 / 0 | 1.50 | 439.75 | 0.00 | 302664 |
| compose/resting/2 | 0 / 0 | 0 | — / — / — | 0 / 0 | 1.69 | 478.28 | 0.00 | 302984 |
| compose/resting/3 | 0 / 0 | 0 | — / — / — | 0 / 0 | 1.67 | 495.26 | 0.00 | 301468 |
| compose/silent/1 | 1466 / 1466 | 331 | 58.92 / 74.05 / 83.74 | 1468 / 603 | 52.38 | 962.53 | 0.00 | 314976 |
| compose/silent/2 | 1488 / 1489 | 316 | 57.50 / 72.56 / 79.99 | 1490 / 530 | 55.02 | 983.62 | 0.00 | 315952 |
| compose/silent/3 | 1464 / 1464 | 333 | 58.79 / 72.19 / 100.92 | 1461 / 605 | 51.26 | 935.79 | 0.00 | 318856 |
| compose/speaking/1 | 917 / 918 | 784 | 94.63 / 122.18 / 143.75 | 939 / 903 | 57.60 | 783.09 | 0.00 | 313376 |
| compose/speaking/2 | 953 / 954 | 786 | 89.13 / 119.90 / 135.70 | 959 / 906 | 57.13 | 757.28 | 0.00 | 315144 |
| compose/speaking/3 | 925 / 926 | 790 | 92.38 / 117.69 / 149.10 | 939 / 906 | 56.43 | 745.27 | 0.00 | 315480 |

| Renderer / state / run | Frame capture load, before → after | Scheduler capture load, before → after |
| --- | --- | --- |
| skia/resting/1 | 6.75 11.47 14.13 → 5.71 10.50 13.63 | 5.71 10.50 13.63 → 6.24 9.95 13.26 |
| skia/resting/2 | 15.09 14.07 16.66 → 10.64 13.03 16.16 | 10.64 13.03 16.16 → 8.19 12.03 15.62 |
| skia/resting/3 | 17.45 15.77 16.40 → 10.31 14.14 15.77 | 10.31 14.14 15.77 → 6.47 12.60 15.12 |
| skia/silent/1 | 6.24 9.95 13.26 → 12.46 11.06 13.50 | 12.46 11.06 13.50 → 16.50 12.31 13.83 |
| skia/silent/2 | 8.19 12.03 15.62 → 13.77 12.86 15.74 | 13.77 12.86 15.74 → 17.35 13.94 15.98 |
| skia/silent/3 | 17.35 13.94 15.98 → 19.59 14.99 16.26 | 19.59 14.99 16.26 → 19.95 15.64 16.44 |
| skia/speaking/1 | 16.50 12.31 13.83 → 18.24 13.34 14.13 | 18.24 13.34 14.13 → 17.88 13.89 14.30 |
| skia/speaking/2 | 17.88 13.89 14.30 → 18.98 14.75 14.59 | 8.04 12.79 16.37 → 15.09 14.07 16.66 |
| skia/speaking/3 | 19.95 15.64 16.44 → 17.35 15.56 16.37 | 17.35 15.56 16.37 → 17.45 15.77 16.40 |
| compose/resting/1 | 15.24 17.28 19.87 → 9.87 15.65 19.15 | 9.87 15.65 19.15 → 7.28 14.11 18.40 |
| compose/resting/2 | 19.37 17.06 18.58 → 11.61 15.38 17.90 | 11.61 15.38 17.90 → 9.24 14.20 17.33 |
| compose/resting/3 | 15.44 14.41 15.42 → 9.67 13.09 14.88 | 9.67 13.09 14.88 → 7.65 12.05 14.41 |
| compose/silent/1 | 7.28 14.11 18.40 → 12.94 14.64 18.37 | 12.94 14.64 18.37 → 16.58 15.32 18.44 |
| compose/silent/2 | 9.24 14.20 17.33 → 12.21 14.29 17.22 | 12.21 14.29 17.22 → 13.28 14.27 17.05 |
| compose/silent/3 | 6.47 12.60 15.12 → 10.81 12.96 15.12 | 10.81 12.96 15.12 → 15.44 13.93 15.38 |
| compose/speaking/1 | 16.58 15.32 18.44 → 18.72 16.05 18.55 | 18.72 16.05 18.55 → 18.42 16.28 18.52 |
| compose/speaking/2 | 18.42 16.28 18.52 → 19.56 16.77 18.57 | 19.56 16.77 18.57 → 19.37 17.06 18.58 |
| compose/speaking/3 | 15.80 14.03 15.40 → 15.60 14.23 15.42 | 15.60 14.23 15.42 → 15.44 14.41 15.42 |

All measured Android Resting runs had zero rendered frames. Frame percentiles and per-frame UI CPU are unavailable for Resting. No scheduled `mqt_v_js` time appeared in the steady-state Perfetto captures. HWUI samples and SurfaceFlinger presentation counts are from separate captures. The latter independently confirms the difference in cadence. Device GPU time and energy are unavailable from this Emulator. The software-backed HWUI GPU histograms reached the 4,950 ms top bucket for Compose Speaking. They do not provide a usable physical GPU comparison.

### Cold mount

On the Android Skia Speaking trace, the first app frame event ended 63.3 ms after the `ArgoVoiceGlowMount` marker with unspecified presentation. The first late presentation was at 229.9 ms. Silent had corresponding intervals of 51.9 and 199.2 ms. Neither trace identifies the first frame containing glow pixels. The pinned Compose revision predates the cold mount launch flag and marker.

### iOS Simulator

Instruments 27.2 rejected both PID attach attempts for Animation Hitches. A Simulator-wide attempt returned “Hitches is not supported on this platform.” Core Animation FPS also returned “The graphics instruments do not support the current device.” Frame percentiles, hitch counts, UI CPU per frame and device GPU time are unavailable.

PID-targeted Time Profiler worked at 1 ms sampling for the table below. These are CPU and RSS measurements of the Skia candidate. Median (min–max) is computed from three fresh processes per state. The preliminary Simulator-wide Resting trace is excluded from this table so all nine runs use the same capture method.

| Skia state | App CPU (%) | Main thread CPU (ms) | RSS (MiB) | Paired RSS delta (MiB) |
| --- | --- | --- | --- | --- |
| Resting | 1.28 (0.23–3.34) | 391.00 (70.00–1021.00) | 334.03 (298.16–348.62) | — |
| Silent | 32.30 (32.12–32.78) | 7720.00 (7681.00–7731.00) | 344.42 (343.80–352.73) | 18.70 (-4.83–46.27) |
| Speaking | 63.25 (63.13–63.88) | 15986.00 (15928.00–16127.00) | 367.55 (353.92–367.61) | 19.89 (18.92–69.45) |

| Skia state / run | Trace duration (s) | App CPU (%) | Main CPU (ms) | Named RN JS CPU sampled (ms) | RSS (KiB) | Load before → after |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| resting/1 | 30.585 | 3.338 | 1021.0 | 0.0 | 356992 | 5.53 11.44 13.37 → 5.23 10.32 12.83 |
| resting/2 | 30.577 | 0.229 | 70.0 | 0.0 | 305312 | 6.21 9.06 12.00 → 5.88 8.52 11.63 |
| resting/3 | 30.583 | 1.282 | 391.0 | 0.0 | 342048 | 5.74 7.16 10.47 → 5.33 6.82 10.14 |
| silent/1 | 30.574 | 32.299 | 7681.0 | 0.0 | 352048 | 5.37 10.26 12.80 → 5.59 9.59 12.41 |
| silent/2 | 30.578 | 32.775 | 7720.0 | 0.0 | 352688 | 5.65 8.42 11.58 → 5.33 7.86 11.17 |
| silent/3 | 30.572 | 32.121 | 7731.0 | 0.0 | 361200 | 5.33 7.86 11.17 → 5.36 7.43 10.80 |
| speaking/1 | 30.602 | 63.133 | 15928.0 | 0.0 | 376368 | 11.97 14.93 14.75 → 8.98 13.57 14.25 |
| speaking/2 | 30.578 | 63.879 | 16127.0 | 0.0 | 376432 | 6.10 9.63 12.40 → 5.97 9.06 12.02 |
| speaking/3 | 30.576 | 63.248 | 15986.0 | 0.0 | 362416 | 5.41 7.40 10.77 → 5.63 7.16 10.49 |

No named RN JS thread CPU samples appeared in the measured steady-state windows. The two separate Skia cold traces contained the request marker, but the unsupported graphics instruments prevented identifying the first presented glow frame. The VoiceGlowKit revision for the comparison is pending.

### Earlier benchmark outcome

On the pinned Android Emulator builds, **Skia is slower than Compose beyond the observed run-to-run spread**. Speaking median p50 is 368.40 ms versus 92.38 ms, with 80 versus 926 HWUI frames per 30 s. Silent also favors Compose. iOS comparison and physical-device performance remain inconclusive.

## Matched-base follow-up

The original Android table compares builds with different Expo and React Native versions on a software-rendered Emulator. Its UI time includes work from that software rendering setup. It cannot establish the size of a regression on an Android phone or decide the renderer choice.

All three follow-up builds share main commit `006de62f5` with Expo 58.1.0 and React Native 0.88.1. The pinned revisions are Skia `83c6a2aae`, Android Compose `a448491f4` (#2830), and iOS VoiceGlowKit `cc690793b` (#2832).

The same API 37 Pixel 10 Pro AVD booted with `-gpu host`. SurfaceFlinger reported the Android Emulator OpenGL ES Translator on Apple M5 Pro, GLES 3.0 (Metal). The Emulator selected host Vulkan via MoltenVK and the guest reported a Goldfish GFXStream virtual GPU backed by Apple M5 Pro. The Emulator warned that API 37 expects GLES 3.1. The graphics paths are host-accelerated and virtualized. Validate both active fixtures before accepting measurements.

For iOS cadence, record the warm fixture with `simctl io recordVideo` and read sample presentation timestamps with AVAssetReader. Compare delivered samples per second, gaps between samples, and consecutive RGB changes in the lower screen band. The recorder can omit identical screens and can miss rendering updates. Run the video captures separately from CPU and memory traces. Keep physical-phone measurements in their own rows.

Run `swiftc -O tools/benchmarks/voice-glow-cadence.swift -o cadence` on the Mac, then `./cadence VIDEO_PATH` to export the sample timestamps and lower-band RGB statistics. For the steady clips, use PTS in [1 s, 31 s) and calculate gaps between consecutive samples. The lower-band change counts use a mean RGB-difference threshold of 0.3 on a 0–255 scale. That threshold can miss visibly subtle changes. These are video sample timings, with no count of renderer submissions or compositor drops.


Both Speaking fixtures drew correctly with `-gpu host`. App gfxinfo reported an OpenGL pipeline for both. The Vulkan device was available to the guest, while the measured app windows used OpenGL. All three blocks alternated renderer order and rotated state order.

### Host-accelerated Android steady state

Cells show median (min–max) over three 30 s runs. Frame time is HWUI completion latency. Presented-frame counts used for UI CPU per frame come from the separate Perfetto trace.

| Renderer and state | p50 (ms) | p95 (ms) | p99 (ms) | HWUI frames | Jank (%) | App CPU (%) | UI ms/confirmed present | RSS delta (MiB) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Skia Resting | — | — | — | 0.00 (0.00–0.00) | — | 1.60 (1.49–1.68) | — | — |
| Compose Resting | — | — | — | 0.00 (0.00–0.00) | — | 1.62 (1.57–1.66) | — | — |
| Skia Silent | 17.34 (17.28–17.39) | 21.64 (21.22–21.91) | 35.19 (34.71–35.36) | 896.00 (892.00–900.00) | 88.45 (87.39–92.11) | 55.03 (54.41–55.29) | 17.23 (16.85–17.37) | 43.99 (42.31–45.48) |
| Compose Silent | 20.03 (18.13–20.89) | 23.73 (21.42–24.16) | 25.15 (22.92–25.33) | 1803.00 (1802.00–1803.00) | 0.00 (0.00–0.00) | 15.30 (14.78–16.62) | 0.75 (0.69–0.80) | 11.90 (11.43–12.29) |
| Skia Speaking | 35.10 (34.60–38.02) | 52.72 (52.59–53.15) | 54.33 (54.16–55.95) | 509.00 (490.00–522.00) | 99.80 (96.55–100.00) | 101.00 (100.94–101.08) | 109.34 (103.40–116.93) | 41.09 (40.33–41.62) |
| Compose Speaking | 20.55 (20.27–20.85) | 24.09 (23.96–24.22) | 25.41 (25.39–25.68) | 1803.00 (1801.00–1803.00) | 0.00 (0.00–0.00) | 14.83 (14.28–15.09) | 0.72 (0.67–0.72) | 15.89 (15.33–16.11) |

| State | Paired Skia−Compose p50 delta (ms) | Paired p95 delta (ms) | Paired p99 delta (ms) | Paired jank delta (percentage points) |
| --- | --- | --- | --- | --- |
| Silent | -2.70 (-3.61–-0.75) | -2.51 (-2.52–0.49) | 10.03 (9.57–12.28) | 88.45 (87.39–92.11) |
| Speaking | 14.34 (14.25–17.46) | 28.76 (28.37–29.06) | 28.74 (28.65–30.55) | 99.80 (96.55–100.00) |

### Host-accelerated Android raw runs

| Renderer / state / run | Frame samples / HWUI rendered | Janky frames | p50 / p95 / p99 (ms) | SF confirmed / late / unspecified | App CPU (%) | Main CPU (ms) | RN JS CPU (ms) | RSS (KiB) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| skia/resting/1 | 0 / 0 | 0 | — / — / — | 0 / 0 / 0 | 1.49 | 436.57 | 0.00 | 302720 |
| skia/resting/2 | 0 / 0 | 0 | — / — / — | 0 / 0 / 0 | 1.68 | 494.63 | 0.00 | 302608 |
| skia/resting/3 | 0 / 0 | 0 | — / — / — | 0 / 0 / 0 | 1.60 | 474.17 | 0.00 | 302236 |
| skia/silent/1 | 892 / 892 | 789 | 17.34 / 21.22 / 35.36 | 876 / 1 / 26 | 54.41 | 14759.79 | 0.00 | 346044 |
| skia/silent/2 | 899 / 900 | 829 | 17.39 / 21.91 / 35.19 | 863 / 1 / 33 | 55.03 | 14990.60 | 0.00 | 347652 |
| skia/silent/3 | 896 / 896 | 783 | 17.28 / 21.64 / 34.71 | 871 / 1 / 22 | 55.29 | 15008.09 | 0.00 | 348804 |
| skia/speaking/1 | 508 / 509 | 508 | 34.60 / 52.72 / 54.16 | 286 / 126 / 220 | 101.08 | 29571.36 | 0.00 | 344800 |
| skia/speaking/2 | 489 / 490 | 490 | 38.02 / 53.15 / 55.95 | 253 / 139 / 238 | 101.00 | 29582.26 | 0.00 | 343908 |
| skia/speaking/3 | 521 / 522 | 504 | 35.10 / 52.59 / 54.33 | 270 / 134 / 224 | 100.94 | 29522.28 | 0.00 | 344852 |
| compose/resting/1 | 0 / 0 | 0 | — / — / — | 0 / 0 / 0 | 1.57 | 467.63 | 0.00 | 304488 |
| compose/resting/2 | 0 / 0 | 0 | — / — / — | 0 / 0 / 0 | 1.62 | 481.96 | 0.00 | 304744 |
| compose/resting/3 | 0 / 0 | 0 | — / — / — | 0 / 0 / 0 | 1.66 | 492.18 | 0.00 | 304820 |
| compose/silent/1 | 1802 / 1803 | 0 | 20.03 / 23.73 / 25.33 | 1781 / 26 / 16 | 14.78 | 1236.59 | 0.00 | 317072 |
| compose/silent/2 | 1801 / 1802 | 0 | 18.13 / 21.42 / 22.92 | 1792 / 36 / 6 | 16.62 | 1440.09 | 0.00 | 316928 |
| compose/silent/3 | 1802 / 1803 | 0 | 20.89 / 24.16 / 25.15 | 1773 / 28 / 24 | 15.30 | 1326.99 | 0.00 | 316520 |
| compose/speaking/1 | 1801 / 1801 | 0 | 20.27 / 23.96 / 25.41 | 1778 / 17 / 20 | 14.28 | 1195.91 | 0.00 | 320756 |
| compose/speaking/2 | 1802 / 1803 | 0 | 20.55 / 24.09 / 25.39 | 1778 / 25 / 19 | 14.83 | 1284.24 | 0.00 | 320444 |
| compose/speaking/3 | 1802 / 1803 | 0 | 20.85 / 24.22 / 25.68 | 1777 / 28 / 21 | 15.09 | 1288.18 | 0.00 | 321316 |

| Renderer / state / run | Frame capture load, before → after | Scheduler capture load, before → after |
| --- | --- | --- |
| skia/resting/1 | 8.87 20.40 20.38 → 6.70 18.25 19.59 | 6.70 18.25 19.59 → 5.01 16.19 18.76 |
| skia/resting/2 | 6.93 6.54 10.67 → 5.58 6.26 10.37 | 5.58 6.26 10.37 → 5.33 6.06 10.08 |
| skia/resting/3 | 5.78 5.68 8.82 → 3.90 5.19 8.48 | 3.90 5.19 8.48 → 3.28 4.90 8.21 |
| skia/silent/1 | 5.01 16.19 18.76 → 5.30 14.73 18.09 | 5.30 14.73 18.09 → 6.00 13.72 17.56 |
| skia/silent/2 | 5.33 6.06 10.08 → 5.68 6.05 9.87 | 5.68 6.05 9.87 → 5.82 6.03 9.67 |
| skia/silent/3 | 5.82 6.03 9.67 → 4.88 5.75 9.37 | 4.88 5.75 9.37 → 4.91 5.62 9.14 |
| skia/speaking/1 | 6.00 13.72 17.56 → 5.47 12.52 16.92 | 5.47 12.52 16.92 → 5.13 11.48 16.31 |
| skia/speaking/2 | 6.15 6.13 11.01 → 6.64 6.33 10.81 | 6.64 6.33 10.81 → 6.93 6.54 10.67 |
| skia/speaking/3 | 4.91 5.62 9.14 → 4.82 5.54 8.95 | 4.82 5.54 8.95 → 5.78 5.68 8.82 |
| compose/resting/1 | 5.13 11.48 16.31 → 4.37 10.39 15.66 | 4.37 10.39 15.66 → 5.02 9.75 15.15 |
| compose/resting/2 | 4.52 6.65 12.32 → 4.02 6.20 11.86 | 4.02 6.20 11.86 → 4.16 5.94 11.47 |
| compose/resting/3 | 4.53 4.87 7.59 → 3.71 4.63 7.36 | 3.71 4.63 7.36 → 4.27 4.65 7.24 |
| compose/silent/1 | 5.02 9.75 15.15 → 4.60 9.06 14.65 | 4.60 9.06 14.65 → 4.49 8.37 14.11 |
| compose/silent/2 | 4.16 5.94 11.47 → 5.36 6.01 11.21 | 5.36 6.01 11.21 → 6.15 6.13 11.01 |
| compose/silent/3 | 3.28 4.90 8.21 → 4.94 5.15 8.13 | 4.94 5.15 8.13 → 4.69 5.07 7.96 |
| compose/speaking/1 | 4.49 8.37 14.11 → 5.19 8.03 13.69 | 5.19 8.03 13.69 → 4.34 7.39 13.16 |
| compose/speaking/2 | 4.34 7.39 13.16 → 4.29 6.98 12.74 | 4.29 6.98 12.74 → 4.52 6.65 12.32 |
| compose/speaking/3 | 4.69 5.07 7.96 → 4.37 4.92 7.75 | 4.37 4.92 7.75 → 4.53 4.87 7.59 |

On this matched-base, host-accelerated Emulator, Skia Speaking delivered a median 509 HWUI frames in 30 seconds, compared with 1,803 for Compose. Skia's Speaking p50 completion latency was 14.34 ms higher in the median paired comparison (14.25–17.46 ms). Median app CPU was 101.00% of one core for Skia and 14.83% for Compose. Silent illustrates why completion latency alone is insufficient. Skia had a lower p50 than Compose while producing about half as many frames and registering 88.45% median jank.

FrameTimeline's unspecified presentations are recorded separately. UI CPU per confirmed present excludes them from the divisor and can therefore overstate CPU per actual presentation. The raw main-thread CPU totals and HWUI frame counts provide independent comparisons. HWUI's GPU histogram covers the virtual OpenGL app-window path and does not account for the entire separate Skia texture producer. These results describe the Emulator and leave GPU time and energy on phones unverified.


| Renderer and state | Virtual HWUI GPU p50 (ms) | p95 (ms) | p99 (ms) |
| --- | ---: | ---: | ---: |
| Skia Silent | 7 (7–8) | 14 (14–14) | 19 (19–19) |
| Skia Speaking | 10 (10–11) | 18 (18–19) | 20 (20–21) |
| Compose Silent | 18 (15–18) | 21 (19–22) | 23 (21–23) |
| Compose Speaking | 18 (18–18) | 22 (21–22) | 23 (23–23) |

### Host-accelerated Android cold recordings

Perfetto captured the request marker in all four cold traces. The separate videos show these first detectable glow frames, after the splash screen and a static card. Frame numbers are zero-based. The detector uses the sustained lower-band rise above mean chroma 0.04, compared with the pre-glow card near 0.003.

| Renderer | State | Recorded frame | Video PTS (s) |
| --- | --- | ---: | ---: |
| Skia | Silent | 54 | 14.443 |
| Skia | Speaking | 55 | 14.505 |
| Compose | Silent | 59 | 14.510 |
| Compose | Speaking | 56 | 14.420 |

These timestamps are relative to the first video sample. The recordings and trace markers were collected in separate runs, so mount-request-to-first-glow latency remains unverified for both variants.

### Matched iOS Simulator CPU, RSS and video cadence

The CPU traces alternated renderer order in each block, using PID-targeted Time Profiler at 1 ms sampling. A failed PID attach was discarded and retried on a fresh launch. RSS comes from the ending process snapshot and uses the same renderer and block's Resting reference. Cells show median (min–max) across three runs. Main CPU is the sampled total for the trace.

The video captures ran separately with the same Simulator settings and the same AVAssetReader analysis. Each Resting clip has one initial still. Silent shows why neither recorded samples nor a fixed pixel threshold directly measure renderer submissions. The recorder produced about 60 Skia or 121 VoiceGlowKit samples per second while the lower-band change threshold counted zero. Speaking recorded more VoiceGlowKit samples and fewer long gaps. The method cannot separate rendered frames from recording behavior, and both graphics instruments rejected this Simulator. Renderer frame percentiles and hitch counts remain unavailable.

| Renderer and state | App CPU (%) | Main CPU (ms) | RSS delta (MiB) | Video samples/s | Recorded gap p95 (ms) | Recorded gap p99 (ms) | Gaps >33.4 ms |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Skia Resting | 0.73 (0.08–2.03) | 224.00 (25.00–620.00) | — | 0.00 (0.00–0.00) | — | — | — |
| VoiceGlowKit Resting | 0.15 (0.08–1.99) | 45.00 (25.00–607.00) | — | 0.00 (0.00–0.00) | — | — | — |
| Skia Silent | 32.94 (32.22–33.12) | 7969.00 (7709.00–8010.00) | 53.62 (46.70–58.50) | 60.00 (59.97–60.00) | 18.33 (18.33–18.33) | 20.00 (20.00–20.00) | 0.00 (0.00–0.00) |
| VoiceGlowKit Silent | 14.75 (14.75–15.08) | 3401.00 (3335.00–3420.00) | 27.02 (-35.47–66.09) | 120.83 (120.37–121.07) | 16.67 (16.67–16.67) | 16.67 (16.67–16.67) | 0.00 (0.00–0.00) |
| Skia Speaking | 64.54 (63.54–64.71) | 16247.00 (15991.00–16332.00) | 66.44 (64.50–77.92) | 59.30 (55.83–59.77) | 18.33 (18.33–26.67) | 25.00 (20.00–36.67) | 5.00 (3.00–27.00) |
| VoiceGlowKit Speaking | 14.80 (14.04–15.66) | 3371.00 (3126.00–3552.00) | 27.05 (12.14–40.17) | 120.90 (120.37–121.43) | 16.67 (16.67–16.67) | 16.67 (16.67–16.67) | 0.00 (0.00–2.00) |

| Renderer / state / run | App CPU (%) | Main CPU (ms) | RN JS sampled (ms) | RSS (MiB) | Samples/s | Lower-band changes/s | Gap p50 / p95 / p99 / max (ms) | Gaps >33.4 ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| skia/resting/1 | 0.73 | 224.00 | 0.00 | 283.02 | 0.00 | 0.00 | — / — / — / — | — |
| skia/resting/2 | 0.08 | 25.00 | 0.00 | 348.86 | 0.00 | 0.00 | — / — / — / — | — |
| skia/resting/3 | 2.03 | 620.00 | 0.00 | 348.67 | 0.00 | 0.00 | — / — / — / — | — |
| skia/silent/1 | 32.22 | 7709.00 | 0.00 | 341.52 | 59.97 | 0.00 | 16.67 / 18.33 / 20.00 / 20.00 | 0.00 |
| skia/silent/2 | 32.94 | 8010.00 | 0.00 | 402.48 | 60.00 | 0.00 | 16.67 / 18.33 / 20.00 / 20.00 | 0.00 |
| skia/silent/3 | 33.12 | 7969.00 | 0.00 | 395.38 | 60.00 | 0.00 | 16.67 / 18.33 / 20.00 / 21.67 | 0.00 |
| skia/speaking/1 | 64.54 | 16247.00 | 0.00 | 360.94 | 55.83 | 55.83 | 16.67 / 26.67 / 36.67 / 48.33 | 27.00 |
| skia/speaking/2 | 64.71 | 16332.00 | 0.00 | 413.36 | 59.30 | 59.30 | 16.67 / 18.33 / 25.00 / 68.33 | 5.00 |
| skia/speaking/3 | 63.54 | 15991.00 | 0.00 | 415.11 | 59.77 | 59.77 | 16.67 / 18.33 / 20.00 / 81.67 | 3.00 |
| voiceglowkit/resting/1 | 1.99 | 607.00 | 0.00 | 281.47 | 0.00 | 0.00 | — / — / — / — | — |
| voiceglowkit/resting/2 | 0.15 | 45.00 | 0.00 | 301.02 | 0.00 | 0.00 | — / — / — / — | — |
| voiceglowkit/resting/3 | 0.08 | 25.00 | 0.00 | 343.30 | 0.00 | 0.00 | — / — / — / — | — |
| voiceglowkit/silent/1 | 15.08 | 3420.00 | 0.00 | 347.56 | 121.07 | 0.00 | 6.67 / 16.67 / 16.67 / 20.00 | 0.00 |
| voiceglowkit/silent/2 | 14.75 | 3335.00 | 0.00 | 265.55 | 120.83 | 0.00 | 6.67 / 16.67 / 16.67 / 18.33 | 0.00 |
| voiceglowkit/silent/3 | 14.75 | 3401.00 | 0.00 | 370.31 | 120.37 | 0.00 | 6.67 / 16.67 / 16.67 / 18.33 | 0.00 |
| voiceglowkit/speaking/1 | 14.80 | 3371.00 | 0.00 | 321.64 | 120.37 | 62.63 | 6.67 / 16.67 / 16.67 / 51.67 | 2.00 |
| voiceglowkit/speaking/2 | 14.04 | 3126.00 | 0.00 | 313.16 | 120.90 | 62.57 | 6.67 / 16.67 / 16.67 / 23.33 | 0.00 |
| voiceglowkit/speaking/3 | 15.66 | 3552.00 | 0.00 | 370.34 | 121.43 | 62.60 | 5.00 / 16.67 / 16.67 / 18.33 | 0.00 |

| Renderer / state / run | CPU trace load before → after | Video load before → after |
| --- | --- | --- |
| skia/resting/1 | 6.57 7.96 7.76 → 6.85 7.80 7.71 | 39.21 29.03 19.05 → 33.25 28.75 19.46 |
| skia/resting/2 | 7.51 6.40 6.68 → 5.15 5.93 6.49 | 18.04 24.51 19.17 → 15.34 22.90 18.85 |
| skia/resting/3 | 6.08 5.95 6.39 → 4.43 5.53 6.21 | 9.88 17.79 17.40 → 8.65 16.37 16.89 |
| skia/silent/1 | 6.54 7.72 7.68 → 5.54 7.29 7.53 | 33.25 28.75 19.46 → 22.81 26.83 19.24 |
| skia/silent/2 | 5.15 5.93 6.49 → 5.69 6.00 6.48 | 15.34 22.90 18.85 → 12.56 21.08 18.39 |
| skia/silent/3 | 6.73 6.23 6.56 → 5.18 5.88 6.41 | 12.19 20.86 18.33 → 10.31 19.17 17.83 |
| skia/speaking/1 | 5.54 7.29 7.53 → 7.47 7.51 7.59 | 22.75 26.75 19.26 → 21.72 26.20 19.45 |
| skia/speaking/2 | 5.85 6.02 6.58 → 7.51 6.40 6.68 | 21.72 26.20 19.45 → 18.04 24.51 19.17 |
| skia/speaking/3 | 5.17 5.87 6.40 → 6.35 6.00 6.41 | 10.31 19.17 17.83 → 9.88 17.79 17.40 |
| voiceglowkit/resting/1 | 6.81 7.36 7.54 → 5.78 7.03 7.40 | 5.78 7.03 7.40 → 6.40 7.06 7.39 |
| voiceglowkit/resting/2 | 5.37 5.90 6.72 → 5.42 5.82 6.64 | 5.94 5.92 6.67 → 5.57 5.85 6.61 |
| voiceglowkit/resting/3 | 5.92 5.64 6.09 → 4.92 5.39 5.97 | 4.85 5.37 5.96 → 3.99 5.05 5.81 |
| voiceglowkit/silent/1 | 6.40 7.06 7.39 → 5.81 6.74 7.25 | 5.82 6.72 7.24 → 6.00 6.66 7.19 |
| voiceglowkit/silent/2 | 5.57 5.85 6.61 → 6.42 6.04 6.63 | 6.55 6.07 6.64 → 6.48 6.14 6.64 |
| voiceglowkit/silent/3 | 4.78 5.56 6.21 → 5.31 5.61 6.19 | 5.21 5.59 6.18 → 4.76 5.43 6.09 |
| voiceglowkit/speaking/1 | 5.84 6.62 7.18 → 5.02 6.25 7.00 | 4.94 6.21 6.98 → 4.95 6.07 6.90 |
| voiceglowkit/speaking/2 | 4.94 6.02 6.86 → 5.73 6.03 6.81 | 5.67 6.02 6.80 → 5.37 5.90 6.72 |
| voiceglowkit/speaking/3 | 5.02 5.48 6.10 → 5.96 5.62 6.12 | 6.20 5.68 6.14 → 5.65 5.59 6.08 |

No named RN JS thread CPU samples appeared in the steady-state traces. Speaking median app CPU was 64.54% of one core for Skia and 14.80% for VoiceGlowKit. The respective main thread totals were 16,247 and 3,371 ms. The CPU difference is larger than the spread across these iOS runs. RSS deltas vary substantially across Resting runs, especially for VoiceGlowKit Silent.

### Matched iOS cold recordings

A sustained mean chroma rise above 0.55 in the lower band identifies the first detectable glow after the splash screen. This cutoff is above the static card's range near 0.48.

| Renderer | State | Recorded frame | Video PTS (s) |
| --- | --- | ---: | ---: |
| Skia | Silent | 78 | 15.817 |
| Skia | Speaking | 75 | 15.787 |
| VoiceGlowKit | Silent | 82 | 15.838 |
| VoiceGlowKit | Speaking | 81 | 15.773 |

These are offsets from the first recorded sample. The iOS recordings and mount signposts were not aligned to frame precision. Mount-request-to-first-glow latency remains unverified.

### Physical phones

| Target | Status |
| --- | --- |
| iPhone | Instruments listed the paired device as offline. No capture. |
| Android phone | ADB could not reach the device. No capture. |

### Matched benchmark outcome

On the host-accelerated Android Emulator, Compose delivered more frames with lower jank and much lower CPU in both active states. On the iOS Simulator, VoiceGlowKit used less CPU in both active states. The matched virtual-device evidence does not support Skia performing within run-to-run noise of the native variants. Physical-phone performance and energy remain unmeasured.
