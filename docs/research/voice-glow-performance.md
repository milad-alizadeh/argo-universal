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

## Results

No Release captures have been accepted. The host remained above the 40 load limit during the build checks. At the last check, the one-, five-, and fifteen-minute averages were 60.11, 84.80, and 92.72.

| Platform | Renderer | Resting | Silent | Speaking |
| --- | --- | --- | --- | --- |
| iOS | Skia | Pending Release build | Pending Release build | Pending Release build |
| iOS | VoiceGlowKit | Pending shared fixture | Pending native synthetic source | Pending native synthetic source |
| Android | Skia | Pending Release build | Pending Release build | Pending Release build |
| Android | voice-glow-compose | Pending shared fixture | Pending native synthetic source | Pending native synthetic source |

The iOS branch was inspected at `f6075aad0` and the Android branch at `4977fa69f`. Both contain their renderers and neither exposes the launch contract at those revisions. Instruments listed the paired iPhone as offline. ADB could not reach the physical Android phone.

Cold mount has a separate trace path and remains unverified on both targets. The candidate uses the standalone fixture, with real Composer integration outside its scope.

**Verdict:** Inconclusive. There are no measured deltas to compare with run-to-run noise.
