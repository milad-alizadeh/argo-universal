# Feed glide: frame-by-frame results

Raw results for the Feed's glide while it follows a streamed answer (ADR-0069, proposed section), measured on 2026-12-03 with `Feed/FeedStreamingReplay` looping. Each run is one CSV here; `runs.csv` sums them up. The recordings themselves are outside the checkout (see the PR).

## How each file was made

- **iOS Simulator** (iPhone 17 Pro, iOS 27.2, development build) and **Android emulator** (Pixel 10 Pro, API 37, development build): `xcrun simctl io recordVideo` and `adb shell screenrecord`, both raw. Every frame of the recording was read with AVAssetReader; each pixel row of a band of the screen (18 to 55% of the height on iOS, 15 to 60% on Android) was reduced to 12 mean luminances, and the vertical shift that best matches the previous frame is `shift_px` (negative is up, the way a follow moves). `ms` is the frame's time in the recording and `gap_ms` the time since the frame before. The iOS recorder writes a frame only when the screen changes, about 60 a second while it moves, at 3 pixels a point. The Android recorder fell back to 720 pixels wide and kept 18 to 60 ms between frames.
- **Web** (Chromium through Playwright): on every animation frame, the top of a row of the Feed's history (`row_top_px`) and the list's `scrollTop`.

## Columns of runs.csv

- `late_or_back_frames_while_streaming` (on the web, every frame in the run that moved the row down by 1 px or more): frames that moved the Feed down by 3 px or more while an answer streamed. A glide that lands a frame after the list's follow shows as the text moving up, then down, then gliding, so it counts here. On iOS a stream runs 2.15 s from the move that brings the answer's row in; on Android the whole recording counts, because its recorder is too coarse to find each stream's start.
- `loop_restarts_excluded`: frames where the looping story started over and the Feed dropped back to its history: 80 px or more down with no upward move in the 100 ms before.
- `jump_frames_while_streaming`: frames that moved the Feed up by more than 75 px (iOS) or 90 px (Android) at once: rows that arrive whole, which move at once by design.
- `mean_gap_ms_while_streaming`, `gaps_over_ms_while_streaming`: frame times while the Feed moves.
- `down_moves_whole_recording`: every downward frame in the recording except loop restarts. It includes the Turn's end, where the list itself moves up and back with or without the glide.
- `load_1min`: the Mac's 1-minute load average when the run started. Other Sessions shared the Mac; compare runs at similar load.

`code`: the commit of the glide, `main` for the instant follow. `049fab2bd (PR)` is the code in the PR; `ea60a586d final` differs from it only in how the code is organised. The PR's comparison is between runs recorded back to back: `ios-16` with `ios-17`, `android-09` with `android-10`, and `web-final2-glide-*` with `web-final2-instant-*`.
