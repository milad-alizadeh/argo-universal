# VoiceGlow performance

## Shared launch contract

- iOS launch arguments: `-ArgoVoiceGlowBenchmark resting|silent|speaking`.
- Android Activity string extra: `--es ArgoVoiceGlowBenchmark resting|silent|speaking`.
- With no recognised argument, boot the regular App and use the real Conversation's levels. In benchmark mode, open the same full-screen fixture on all branches, with the frosted Composer at the bottom, no keyboard, no Server and no live call.
- Expose the launch mode once through `ArgoConversationLevels.benchmarkMode()`. Reserve peer ID `-1` for the candidate’s benchmark `start` and `stop`. The native renderer can consume the readings directly. Skia subscribes from its native primitive and writes to a Reanimated SharedValue. The fixture uses the same VoiceGlow props on all branches. The fixture lives in `apps/universal-app/src/lib/voice-glow-benchmark.native.tsx`. Start sampling only after the active renderer mounts. Resting omits the renderer entirely and keeps the source stopped. Silent and Speaking keep the renderer active and publish raw input/output pairs every 100 ms, starting at sample zero. Silent publishes (0, 0). Speaking publishes (0, 0.5 + 0.4 × sin(2π × 0.7 × n/10)). Use a monotonic clock and skip overdue steps rather than replaying them in a burst. Stop and reset the source when the fixture unmounts.
- Replace the WebRTC reading at the native emission point. Publish to the same native consumer that receives real readings on VoiceGlowKit and Compose, and the same UI worklet and SharedValue on Skia. All renderers use max(input, output). Keep per-reading work off the RN JS thread.

## Run protocol

Use the same Release build configuration, fixture, Appearance, display scale and refresh setting on both builds for a platform. Pin the exact revisions and record the Simulator model/runtime, Android AVD/system image, host and any physical-device OS versions. Run one heavy job at a time. Record `uptime` before every build and before and after each capture. Require all three load averages below 40 at both capture boundaries and discard captures with known interference.

Run three blocks per device. Each block covers both variants in Resting, Silent and Speaking, with a fresh process per state. Alternate which variant runs first and rotate state order between blocks. Start the 30 s steady-state interval after at least five seconds of fixture warm-up. Use a separate cold trace per active state with `ARGO_VOICE_GLOW_TRACE=cold`. The App launch flag `-ArgoVoiceGlowColdMount` (iOS) or Activity extra `--ez ArgoVoiceGlowColdMount true` (Android) leaves the card in place while the profiler attaches. After 12 seconds the fixture emits `ArgoVoiceGlowMount` immediately before requesting the mount. Measure to the first presented frame attributable to the glow and keep launch time separate. Reject a cold trace if it missed the marker or cannot identify presentation of the glow. Confirm the first visible drawing in an independent recording rather than running the recorder during steady-state traces. Keep native/Skia Resting samples even when both drawings are absent.

Use `tools/benchmarks/voice-glow-capture.sh` once per cell repetition. Set `ARGO_VOICE_GLOW_TRACE=threads` for a separate scheduler capture with the same settings. Save stdout, stderr and traces outside the checkout. Verify the fixture and state before accepting a capture.

- iOS: export Animation Hitches frame durations and hitch counts from the trace. Use a separate Time Profiler capture for main-thread work and the RN JS thread, and report sampling resolution. The Simulator harness saves cumulative process CPU time and RSS in KiB just before and after recording, with monotonic timestamps. Divide the CPU-time delta by the actual sampling interval. This interval includes recorder startup and teardown. Report the interval and use the ending RSS for the Resting comparison. Check that the system actually exposes the target and records frames.
- Android: use gfxinfo framestats and the aggregate jank counters. The framestats ring buffer can wrap in 30 s, so the harness schedules snapshots against a monotonic clock, with the final dump requested at 30 seconds. Deduplicate rows by window and intended vsync timestamp. Use the final cumulative counters for frame count and jank, and compare them with the captured rows to audit coverage. Run `python3 tools/benchmarks/voice-glow-gfxinfo.py CAPTURE_DIR` to calculate frame percentiles and retain the counters. Frame time here is HWUI completion minus intended vsync, which differs from iOS presentation and only supports comparisons within Android. Pair with a separate Perfetto scheduler capture for UI and RN JS running time and app CPU. Check SurfaceFlinger FrameTimeline for actual cadence and missed presentations, because the Skia texture producer can stall without increasing HWUI’s jank count. Record GPU slices only if the target exposes them. Use CPU time divided by elapsed time, with 100% equal to one core.
- Report per-run frame p50/p95/p99, frame count and jank count/rate, UI work per frame and RN JS thread activity, CPU, resident memory and cold mount. Report memory deltas against the same build/device/block's Resting run. Mark missing counters as unavailable. A resting screen may produce few frames. Report its sample count and avoid assigning zero frame time to an empty trace.
- A Simulator or Emulator can compare host-observed behavior under matched conditions. Its GPU timings and energy do not represent phone hardware. Keep physical-device rows separate.

Compare paired Skia-minus-native deltas within each block, by platform and state. Report each raw value and the median and min–max across the three runs. Use the observed repeatability of each renderer and baseline to contextualise the delta. A consistently worse tail or jank rate warrants investigation even if medians are close. With three repeats, overlapping ranges alone are insufficient evidence of equivalence. If the noise could hide a meaningful regression, leave the comparison inconclusive.

## Results to date

Skia built successfully in Release from `ee82ca575`. The iOS target was an iPhone 17 Pro Simulator on iOS 27.2 (24B8117). Android used the Pixel 10 Pro profile with the API 37 Google Play ARM64 image, revision 7, at 60 Hz. The emulator selected software GLES (ANGLE) and Vulkan (Lavapipe). Both fixtures used dark appearance. Neither physical phone was reachable for capture.

| Platform and renderer | Resting | Silent | Speaking |
| --- | --- | --- | --- |
| iOS Skia | First CPU trace below. Animation Hitches unavailable. | Screenshot captured. Traces pending. | Screenshot and recording captured. Traces pending. |
| iOS VoiceGlowKit | Awaiting relayed revision | Awaiting relayed revision | Awaiting relayed revision |
| Android Skia | Three frame and scheduler captures below | First frame, scheduler and cold traces | First frame, scheduler and cold traces |
| Android voice-glow-compose `241e9c3d8` | Pending | Pending | Pending |

Android Compose at the relayed `241e9c3d8` uses Expo 58.0 and React Native 0.88.0. The Skia build uses Expo 58.1 and React Native 0.88.1 from #2828. Treat the pinned comparison as evidence from two Release builds with those framework differences. A matched follow-up needs the Compose revision on the same base.

### First Resting captures

iOS Instruments 27.2 rejected both PID attach attempts for Animation Hitches. A Simulator-wide capture then returned “Hitches is not supported on this platform.” Simulator-wide Time Profiler captured the app successfully at 1 ms sampling. Use `ARGO_VOICE_GLOW_IOS_ALL_PROCESSES=1` and select the PID from `launch.txt` when exporting. Frame duration and hitch counts are unavailable from that instrument on this Simulator.

| Platform, run | Frame count / jank count | App CPU (% of one core) | Main thread CPU (ms) | Ending RSS (KiB) | Frame capture load, before → after |
| --- | --- | ---: | ---: | ---: | --- |
| iOS Skia 1 | unavailable | 0.084 | 24.0 | 222048 | 16.22/31.50/36.62 → 25.71/30.49/35.65 (Time Profiler) |
| Android Skia 1 | 0 / 0 | 1.485 | 437.337 | 238492 | 15.59/22.55/30.15 → 15.30/21.59/29.41 |
| Android Skia 2 | 0 / 0 | 1.330 | 392.873 | 300060 | 8.69/15.49/25.30 → 8.95/14.63/24.48 |
| Android Skia 3 | 0 / 0 | 1.525 | 450.642 | 301240 | 9.23/13.99/23.80 → 10.10/13.56/23.13 |

The iOS sample spanned 30.792 s and recorded 26 ms of app CPU, including 24 ms on the main thread. The Android CPU numbers use separate Perfetto traces of 29.861, 29.956 and 29.971 s. No named RN JS thread CPU samples appeared in these Resting captures. With zero presented Android app frames, all frame percentiles, jank rate, and main-thread time per frame are unavailable. The Android median CPU is 1.485% (1.330–1.525%). The median main-thread CPU is 437.337 ms (392.873–450.642 ms). RSS varied (median 300060 KiB, 238492–301240 KiB). Run 1 showed 53468 KiB swap PSS. Runs 2 and 3 showed zero swap. Retain the raw values and confirm matched memory conditions before using these baselines for a memory delta.

### First Android active captures

| State, run | HWUI frames sampled / rendered | Janky frames | p50 / p95 / p99 (ms) | Main thread CPU (ms) | Ending RSS (KiB) | Frame capture load, before → after |
| --- | ---: | ---: | --- | ---: | ---: | --- |
| Silent 1 | 175 / 176 | 176 | 167.073 / 268.133 / 300.410 | 19137.311 | 326148 | 15.89/14.46/20.77 → 17.51/15.10/20.69 |
| Speaking 1 | 78 / 78 | 78 | 383.701 / 433.655 / 451.635 | 20218.144 | 330728 | 14.19/13.12/21.29 → 17.82/14.21/21.31 |

Perfetto independently captured 76 late Speaking presentations over 30 seconds. On the separate Speaking cold trace, the mount marker appeared on `mqt_v_js` as expected for a one-time mount request. The first app frame event ended 63.3 ms after the marker and had an unspecified presentation status. The first reported late presentation was at 229.9 ms. The trace does not identify which frame first contained glow pixels, so neither delta is a confirmed cold-mount measurement. The iOS cold trace is pending.

The candidate uses the standalone fixture.

**Verdict:** Inconclusive. No paired Skia-minus-native results yet.
