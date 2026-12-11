# Phone performance: dropped frames, slow reopen, and the watchdog crash

Researched 2026-11-30 by measuring an iPhone 16 Pro (iOS 27.2.1) running the Debug build of `main` at 5eed7d531, served by the main checkout's Metro. Sources are the device's own crash logs, the Hermes debugger (CDP) attached through Metro, and this repo's code. Where something was not measured, it says so.

Short answer: the JS thread is saturated, mostly by renders nobody sees. The Sessions list redraws every row several times a second while hidden; the Markdown fade, the shimmer and the wave bars each force a commit and a layout pass per frame; and those per-frame layouts are also one half of a deadlock that iOS ends by killing the App. The cache is in place and is not what makes a reopen slow: drawing from it is.

## How it was measured

- **JS-thread frames, React commits, renders per component, changed props.** A probe evaluated in the running App over CDP: a `requestAnimationFrame` loop for frame gaps, and a wrapper on `__REACT_DEVTOOLS_GLOBAL_HOOK__.onCommitFiberRoot` that walks each commit for fibers that did work and diffs their props. Counts do not depend on load; timings do.
- **JS CPU profile.** CDP `Profiler.start` / `Profiler.stop`, 12 to 14 s each.
- **Reopen.** A script in the App pressed Back, then navigated to a Session as a row press does, and sampled the Feed list's `getState()` each frame for 9 s: first rows, last change to scroll or content length, and how many times each changed. Nobody touched the screen, so every scroll change is the list repositioning itself.
- **Crash logs.** `xcrun devicectl device copy from --domain-type systemCrashLogs`.

Limits:

- **Dev build.** About 28% of busy JS time in the profiles is React's dev instrumentation (`createTask`, `logComponentRender`, `structuredClone`, `errorStackGetter`). A Release build will be faster by about that share; the ratios between scenarios should hold. The "Argo Release" build on the phone cannot start (see Crashes), so no Release numbers exist yet.
- **No UI-thread numbers.** `xctrace` ends every recording after about 1.6 s with "Device disconnected" because the phone is attached over Wi-Fi. Animation Hitches, Time Profiler and Allocations need a USB cable.
- **The probe costs something.** It walks the fiber tree on every commit.
- **Two of the early Feed-scroll windows had two extra Session screens mounted**, pushed by the first version of the navigation script. The Conversation, streaming and reopen numbers below were taken without them.
- **Heap sampling is unsafe on this build.** `HeapProfiler.stopSampling` overflowed Hermes's stack and killed the App (19:40:33). It was not used again, so there is no allocation-site data.

## Baseline

| Scenario | JS-thread fps | Time in frames over 33 ms | Longest stall | React commits/s |
|---|---|---|---|---|
| Conversation running, nothing streaming | 30–45 | 5–9 s of 20 s | 0.3–1.5 s | 11–12 |
| Four minutes of real use during a Conversation (19 windows) | 22.9 mean, 5.5 worst | 64% of the time | 3.8 s | 12.6 |
| Markdown fade running (6 windows with over 50 fade renders) | 5.5–20 | 7.3–9.8 s of 10 s | 0.6 s | 13–17 |
| Shimmer running (worst window, 649 character renders) | 7.3 | 6.4 s of 10.8 s | 3.8 s | 7.3 |
| Text streaming + shimmer + Conversation | 5.9 | 8.4 s of 10.2 s | 0.7 s | 16.7 |
| Scripted scroll of a long Feed (Session 9127970f) | 2–3 | 9–10 s of 10 s | 2.1 s | 10–14 |

Voice waves: the bars step on the UI thread, so their smoothness is a UI-thread number and is not measured yet. What is measured is their input: the spectrum is copied to the UI thread from a JS `requestAnimationFrame` loop (`use-band-frame.ts`), so it arrives at the JS frame rate in the table above.

Sessions list scrolling: not measured by script, because the list exposes no scroll handle to drive and the owner had a Session open. The owner read about 1 fps on the React Native perf monitor while scrolling it.

### Reopening a Session

| Scenario | Rows held before | First rows | Settled | Scroll moved | Content length changed | JS blocked in 9 s |
|---|---|---|---|---|---|---|
| Reopen, Feed in memory, long (9127970f), three runs | 754–777 | 1.5–2.5 s | 5.5–7.7 s | 2–3 times | 1–4 times | 6.4–8.9 s |
| Reopen, Feed in memory, short (70eb3603) | 40 | 0.4 s | 0.5 s | 0 | 0 | 1.1 s |
| First open after App start, Feed kept on the Device (9127970f) | none in memory, 165 after | 1.3 s | 8.2 s | 3 times | 3 times | 3.9 s |
| First open, never seen on this Device (70eb3603, 9cb991aa) | none, 40 after | 1.3–1.8 s | 2.2–2.5 s | 0 | 0 | 2.7–4.8 s |
| Open with new messages arriving (this Session) | none in memory, 164 after | 3.0 s | 4.6 s | 1 time | 0 | 6.8 s |

In every long reopen the first frame after the press was one JS block of 1.5 to 2.5 s: the first rows appear when that block ends.

### Memory

| Measure | Value |
|---|---|
| JS heap in use | 150–480 MB, swinging with each collection |
| Young-generation collections | 20–30 a second |
| Allocation rate | about 7 MB/s |
| Heap floor (lowest per 30 s), one minute after launch | 150 MB |
| Heap floor two minutes later, while a long Feed paged in older rows | 201 MB |
| Longest single collection before the 19:40 restart | 6.7 s |
| TanStack Query cache, as JSON | 6 MB (Feeds 3–5 MB) |
| Mounted fibers | 8,500 on the Sessions list; 14,000–17,000 with one Session open |

No leak is shown. The cache and the mounted tree are small, so the size is the dev bundle plus short-lived garbage from rendering. The floor did rise 50 MB in two minutes, which a longer run on a Release build has to explain. Today's only Jetsam report does not name Argo.

## After the fixes on this branch

Taken on 30 November on the same phone, with the dev build serving this branch (which also holds PR #2774 and `main` as of `63fefece8`). The Session is the same one, about 830 rows and 142,000 pt. "Before" is the main checkout at `5eed7d531`.

| Scenario | Before | After |
|---|---|---|
| Conversation running, nothing streaming, 20 s windows | 30–45 fps, 5–9 s in slow frames | 35–41 fps, 8–9 s in slow frames |
| A window with text arriving (184 runs) | 5.5–20 fps | 38.7 fps |
| One silent minute on the Feed in a Conversation, JS thread busy | 51 s of 60 s (not a controlled minute) | 12.6 s of 60 s |
| One minute with the owner speaking, JS thread busy | not taken | 33.4 s of 60 s |
| Slow scripted scroll, 19.2 s planned | 37.3 s, 2–3 fps | 25.5–50.6 s, 4.7–11.3 fps |
| Hard flings and long jumps, 15.3 s planned | 70.2 and 73.1 s; longest stall 5.1 s | 21.0 and 43.9 s; longest stall 1.2 and 2.1 s |
| Rows that changed height after they were drawn, per fling pass | 218 and 494, by up to 1176 pt | 0 in three passes |

The fling plan: two rounds of eight animated jumps of 6000 pt up and eight down, one every 300 ms (about 20,000 pt a second), then six unanimated jumps across the Feed.

What the numbers do not show is a smooth Feed. Hard flings still stall the JS thread for most of the run, and the owner still sees blank space (cause 11). A Conversation with nothing streaming is no better than before.

## Root causes

### 1. The Sessions list redraws every row, hidden or not

In 15 s with a Session's Feed on screen, `SessionListRow` rendered 559 times. Of those, 19 followed a change to the row's `session`; the rest followed a change to `tree` alone. The chain, from the probe's changed-props counts:

- `SessionsListContent` re-rendered 86 times because `agents` and `onRefresh` changed identity each time.
  - `installedAgents()` sorts into a new array on every call (`features/agents/utils/installed-agents.ts`), and `useInstalledAgents` called it on every render.
  - `refreshPages()` returned a new closure on every render (`screens/sessions/use-session-pages.ts`).
- Each of those renders ran `renderItem` for every row, and `sessionTree()` builds a new object per row (`sessions-list-tree.ts`), which defeats `memo(SessionListRow)` and changes `ListTreeContext`, so `ItemPress`, `TreeLane` and `ItemProgress` render too.

Over four minutes of real use the hidden list rendered 30 rows a second. A Storybook test reproduces the first link: on the unfixed code a single changed Session hands `SessionListView` new `agents` and `onRefresh` as well as `sessions`.

This is the most likely cause of the 1 fps the owner saw scrolling the list: each scroll frame that re-renders the list renders every mounted row.

### 2. The Markdown fade is driven from JS

`ArrivingRun` on iOS and Android (`kit/.../markdown/arriving-run.tsx`) kept one `requestAnimationFrame` loop and called `setState` on every frame for every run still fading. A run is text inside a paragraph, not a view, so each step is a React render, a Fabric commit and a re-layout of the paragraph. The fade steps only as fast as the JS thread: at 5.9 fps it visibly jumps, and each re-layout can change a row's height, which is what moves the Feed.

### 3. The shimmer animates one `Animated.Text` per character

`shimmer-sweep.tsx` splits the line into characters and gives each an animated opacity. A nested `Text` is not a view, so Reanimated cannot set its opacity directly: every frame commits the line and lays it out again on the main thread. The worst window recorded 649 character renders and a 3.8 s stall.

### 4. The wave's levels come through the JS thread

The bars themselves step on the UI thread (`useFrameCallback` in `use-band-frame.ts`), but each bar's animated style sets `height` and `top`, which go through a commit and a layout pass, for about 30 bars. Their input is the JS thread's:

- On a phone the levels come from WebRTC `getStats`. `PhoneLevelSampler` asked every 50 ms without waiting for the last answer. A phone has no spectrum: all 16 bands hold the one level.
- A JS `requestAnimationFrame` loop copied both voices' bands into a shared value on every frame, silent or not.

Changed on this branch: the sampler asks ten times a second and never while a read is out, and the loop sends the bands only when they changed. In the one-minute profiles `getStats` and the frame loop cost under 0.5 s of JS time, so this is not where the heat comes from; it removes wake-ups, no more. The design that takes the levels off the JS thread is in "Voice waves without the JS thread" below.

### 5. Reanimated applies every animated style through a commit

`IOS_SYNCHRONOUSLY_UPDATE_UI_PROPS` is `false` in `react-native-reanimated` 4.7.1's static feature flags and the App does not set it, so even opacity, transform and colour go through a Fabric commit and layout on each frame. Turning it on is a `package.json` entry and a native rebuild.

### 6. The crash is a deadlock between those per-frame layouts and React's own

`Argo-2026-11-30-195056.ips` and `Argo-2026-11-28-183606.ips` are the same event: `0x8BADF00D`, "scene-update watchdog transgression … exhausted real (wall clock) time allowance of 10.00 seconds", thermal state "serious".

- **Main thread:** `REANodesManager onAnimationFrame` → `performOperations` → Yoga layout → `ParagraphShadowNode::measureContent` → `TextLayoutManager::measure` → waiting on the mutex of `SimpleThreadSafeCache<TextMeasureCacheKey, …>`.
- **JS thread:** a React commit's layout → the same `TextLayoutManager::measure`, holding that mutex → `RCTTextLayoutManager` → `NSTextStorage processEditing` → `NSNotificationCenter post` → `-[NSOperation waitUntilFinished]`, which waits for the main thread.

Each thread waits for the other. The App freezes and iOS kills it at the next scene update. The cache holds its lock while it measures, so any main-thread text layout that overlaps a JS-thread text layout can deadlock; Reanimated's per-frame commits (causes 3 to 5) are what put text layout on the main thread every frame. Removing them removes the trigger, not the underlying hazard in React Native 0.88, which is worth reporting upstream.

### 7. The dev build, and a Release build that cannot start

Three `Argo-2026-11-30-*.ips` reports for `dev.argo.app.release` end at launch in dyld: `Symbol not found: _$s15ExpoModulesCore9AnyModulePAAE11_classTypesSayAA12SharedObjectCmGvgZ`, referenced from `ExpoCamera`, expected in `ExpoModulesCore`. The installed Release app mixes frameworks from two builds. Daily use is therefore on the dev build, with its extra 28% of JS work.

### 8. Back with nothing below

"The action 'GO_BACK' was not handled by any navigator" appeared once while a script was pressing Back. The script only called `router.back()` when `router.canGoBack()` was true, so the likeliest cause is its Back landing together with a Back the owner pressed. The App has the same gap on its own: `goBack()` (New Project's Cancel and done), the Server page's Back and a Plugin's `pop` action called `router.back()` with no check, which fails on a page opened by a link or left alone by a reload.

### 9. A Conversation does not come back by itself (separate finding, partly tested)

After each of the two App deaths during this work the Conversation stayed ended until the owner started it again. The owner also reports losing sound, or the whole Conversation, when the Server restarts or the Connection drops. Neither of those was tested here: restarting the Server or Metro was off limits. It is a finding of its own, apart from frame rate, and needs its own test: restart the Server and drop the network mid-Conversation, and record whether sound returns without a tap.

### 10. A prompt with Show more reached its height in three turns

Recording every change to the list's size map during a scripted scroll showed 24 of the 27 rows that changed height after their first draw were prompts with "Show more". Each went 167 pt, 143 pt, 169 pt over 150 to 400 ms, every time the list drew it: the clamp took the content's height from `onLayout`, measured each line with an async call for the cut, and the bubble added "Show more" from a passive effect. The list placed the next rows against the first height, so they sat over each other until the JS thread reached the later turns. The other three rows were a running Tool call and a transcript still being spoken, which grow because their content does.

Two changes, in this order. React Native answers `measure` inside the call (checked on the phone), so the clamp now reads the height and the cut in layout effects and all of it lands before the screen draws. Then, by the owner's decision, a phone's prompts are not clamped at all: on iOS and Android a prompt shows its whole text with no "Show more", and its height is the one it is first laid out with. A long delegated prompt now fills more than a screen. The web keeps the clamp.

### 11. Fast scrolling outruns the JS thread, and the screen goes blank

The owner sees blank space on fast scrolls. Stills of the real screen taken about every 1.45 s during one fling pass on this branch: of about 16 taken while flinging, 2 showed a completely empty Feed and 1 a third empty. Everything filled in within about 0.5 s of the scrolling stopping, and nothing was still blank, empty or drawn over another row 8 s later. Rows that "do not load at all" were not reproduced once the scroll stopped. How long a blank lasts was not measured: this phone does not offer screen recording to the Mac, the stills are 1.45 s apart, and the JS thread, the only other place to measure from, is stalled exactly while the screen is blank. Overlap while new rows load was looked for in the same stills and in the rows' on-screen frames and not seen on this branch; that is 23 stills, not proof.

The list's settings are not the limit:

- `drawDistance` is 1600 pt on iOS and Android (600 pt until the list has settled after opening). A hard fling covers 1600 pt in about 80 ms.
- `estimatedItemSize` is 138 pt, with a measured average per row kind through `getItemType`.
- `recycleItems` is on. A row's content is keyed by its entry, so a recycled cell still mounts its content fresh.

The limit is the JS thread, which draws every row. It was stalled for 29 to 50 s of each 13.8 s fling plan. A profile of a fling shows no single hot function: 20% is the Fabric commit and layout (`completeRoot`), 9% garbage collection, 9% React's context propagation, and about 11% is cost of the dev build and the attached debugger. Which props and which list are right for the Feed is the Feed list research Session's question (`docs/research/feed-list-architecture.md`); this report only measures.

### 12. The phone gets warm

No device CPU, UI-thread or battery reading was possible: `xctrace` drops over Wi-Fi and the phone was not on a cable. What was measured is the JS thread, with no probe installed and no scripted scrolling:

- Silent minute on the Feed in a Conversation: busy 12.6 s of 60 s on this branch.
- A minute with the owner speaking: busy 33.4 s of 60 s. Almost all of it is React committing the Session screen (32.9 s under `performWorkOnRoot`) while components themselves rendered for about 1 s: each commit of this tree costs tens of milliseconds on the dev build whatever changed. About 9 s of the 33 s is dev-only (`logComponentRender`, `createTask`).
- A minute on main: busy 51 s of 60 s, but the owner and a running Agent were not held still for it.

What kept running with nothing changing, on main: the Sessions list behind the Feed redrawing rows (cause 1), the shimmer (cause 3), the call timer once a second, the latency panel (since removed on `main`), and the Session screen rendering 2.5 to 4.5 times a second and redrawing the Feed each time because `loadOlder` was a new function on every render. This branch fixes the first two; the change for the last is in but was not measured again on the phone.

A large share of the heat during this work was the measuring itself: minutes of scripted flinging on a dev build with a profiler attached keep the JS thread at 100%. The app's own share needs a cable and a Release build to state in watts or CPU percent.

## Why a cached Feed is not instant

The cache exists, is persisted, and is not gated on the network. What #2685 planned, #2709 built:

| Question | Answer |
|---|---|
| In memory or persisted? | Both. In memory for 24 hours (`gcTime`), and on the Device through TanStack's per-query persister (`experimental_createQueryPersister`) over AsyncStorage, one key per query, per Server (`server-cache.ts`, `server-cache-store.ts`). |
| What is persisted? | The Session list, each Feed and its snapshot, and Plugin page trees. A Feed is written at most every 2 s, trimmed to its newest 150 rows; 20 Feeds are kept per Server. |
| Keys and times? | `['feed','window',sessionId]` and `['feed','snapshot',sessionId]`, `staleTime: Infinity` (the subscription keeps a Feed current), `gcTime` 24 h, structural sharing off for the Feed. These are right. |
| Gated on a fetch? | No. With the Feed in memory the view draws from the cache and the subscription resumes after the held revision. After an App start `useRestoreFeed` reads the Device copy first, which is asynchronous because AsyncStorage is, then opens the subscription. |
| `initialData` or `placeholderData`? | Neither. The Device copy is put in the cache with `setQueryData` before the subscription opens. `initialData` needs the value synchronously at first render, which AsyncStorage cannot give. |

So the time goes elsewhere:

1. **Drawing costs seconds and grows with the rows held.** 40 rows in memory reopen in 0.4 s; 760 rows take 1.5 to 2.5 s to the first row, in one JS block. The Device copy is trimmed to 150 rows but the copy in memory is not, so a Session read for a while reopens slower than it opens after a restart.
2. **The list repositions after it draws.** Long reopens moved the scroll offset 2 to 3 times and changed content length up to 4 times over 5 to 8 s: rows are measured after they mount, the saved place is sought again, and older history pages in above.
3. **The JS thread is already busy.** Causes 1 to 3 take 60% to 90% of it, so the work of an open queues behind renders of a hidden list.

What #2685 left out, by its own list: its phase 5 items on the first open ("one mechanism to open at the end", "request older history only after the list settles", "a smaller first drawDistance") are what the reposition counts above measure, and nothing bounds the window held in memory.

### The conventional fix

No custom cache or store is needed; the pieces are TanStack's and Legend List's own.

- **Keep the persister that is there.** It is the documented per-query persister. MMKV would make the read synchronous and allow `initialData`, but restore is not the bottleneck measured here (a restart's first rows came at 1.3 s, sooner than a long reopen from memory), so it is not worth a native dependency yet.
- **Bound the window held in memory when a Session is left**, with the same `keepNewestRows(feedPageSize)` the Device copy uses, written with `setQueryData`. A reopen then draws at most 150 rows, and older rows page in as they do now.
- **Render cached rows first, reconcile after.** Already the design: draw from the cache, then apply events after the held revision. Keep it, and do not request older history until the list has settled.
- **Stop rows moving.** Keys are already stable (`rowKey`). Open at the end with the list's own `initialScrollIndex` / `maintainScrollAtEnd` instead of a seek after mount, keep per-type size estimates current, and remove the animations that change a row's height after it is drawn (cause 2).

## Voice waves without the JS thread

The owner's direction: the audio level and the wave must not go through the JS thread. What is there today is in cause 4. `react-native-webrtc` 155.0.1 exposes no level event and no audio renderer to JS or to another module; its only audio hooks are `WebRTCModuleOptions.audioDevice` on iOS and `audioDeviceModule` on Android. Whether the bundled libwebrtc lets a second module attach a renderer to the remote track (`RTCAudioRenderer`, `AudioTrackSink`) was not verified: the Pods and Gradle caches were not readable here.

| Option | Level source | JS thread | Native rebuild | Risk |
|---|---|---|---|---|
| A. Native code writes a level the UI-thread frame callback reads (an atomic the worklet reads, or `scheduleOnUI` from C++) | Native tap on the WebRTC tracks | Out of the loop | Yes | High: worklets 0.13 documents `createSynchronizable` for JS, but no supported way for Swift or Kotlin to write one; the C++ "stable API" is for library authors and has changed between versions |
| B. A native wave view (Expo Modules view, `CADisplayLink` / `Choreographer`) that reads levels and draws itself | Native tap on the WebRTC tracks | Out of the loop | Yes | Medium to high: the band's motion and look are ported to Swift and Kotlin and kept matching the web's; the new view needs a design |
| C. Keep the JS source, make it cheap | `getStats`, ten times a second | Wakes for each reading only | No | Low |

Recommendation: C is done on this branch. For the native step, first prove the level source on a build: can a module of ours attach to the remote track and the microphone without replacing the audio device. If it can, prefer B for the phone: it uses only documented Expo Modules and platform APIs, where A leans on worklets internals, against the rule to use libraries the documented way. Either needs a native rebuild and the owner's decision; nothing native was built.

Open decisions for the owner: whether a real spectrum is wanted on the phone (today all bands show one level), and whether a native view may replace the JS-drawn band on iOS and Android.

## Fix plan, ranked

Measured results are in "After the fixes on this branch"; the gains below for work not started are estimates.

| # | Fix | State | Expected gain |
|---|---|---|---|
| 1 | Sessions list: keep `agents`, `onRefresh` and each row's tree lane stable | Done on this branch, with a test that fails on the unfixed code | Removes about 95% of row renders (559 → about 19 per 15 s) and most of the 11–15 commits a second; should lift Sessions list scrolling and every other scenario |
| 2 | Arriving text shows at once on iOS and Android | Done on this branch | Removes a render, a commit and a paragraph layout per frame per run; removes the Feed movement the fade caused |
| 3 | Shimmer line holds still on iOS and Android | Done on this branch | Removes a commit and a line layout per frame per shimmering line, and one main-thread text layout per frame from the deadlock |
| 4 | Back falls back to the section's list when nothing is below | Done on this branch, with a test | No red error, no dead Back |
| 5 | Wave levels: ask ten times a second, never overlapping; send bands only when they change | Done on this branch, with tests | Removes a JS wake-up per frame and overlapping stats reads |
| 5b | Wave bars: native levels and drawing off the JS thread (see "Voice waves without the JS thread") | Not started; needs a native rebuild and a decision | Makes the waves independent of JS stalls |
| 6 | Turn on `IOS_SYNCHRONOUSLY_UPDATE_UI_PROPS` | Not started; needs a native rebuild | Remaining opacity, transform and colour animations skip the commit entirely |
| 7 | Bound the Feed window held in memory on leaving a Session | Not started | Long reopen first rows from about 2 s toward the 0.4 s a short window measured |
| 8 | Open the Feed at its end with the list's own props; page older history only after it settles | Not started; builds on PR #2774 | Scroll moves on open from 2–3 to 0 |
| 9 | Rebuild and reinstall the Release app; take every later number on it | Not started | About 28% less JS work in daily use, and honest timings |
| 11 | A phone's prompts show whole, with no Show more; the web's clamp measures before the screen draws | Done on this branch, with a test of the cut | Rows changing height after they were drawn: 218–494 per fling pass to 0 |
| 12 | The Feed's `loadOlder` stays the same function between renders | Done on this branch; not re-measured on the phone and no test | The Feed should no longer redraw each time the Session screen renders |
| 13 | Blank space on fast scrolls | Not started here; the Feed list research Session owns it | See cause 11 |
| 10 | Report the text-measure lock deadlock upstream, with both crash logs | Not started | Removes the hazard itself |

Follow-ups for the animations removed in 2 and 3, once the rest is smooth:

- **Fade:** done. Each arriving run fades as one view on the UI thread: the block holds the run's place unseen and a copy of the block, laid over it, fades the run in (`kit/.../markdown/stacked-prose.tsx`). No render, commit or layout while a fade plays; at most four copies of the block being written exist.
- **Smooth follow:** done. The frame around the Feed's list glides while the Feed follows text being written: one transform on the UI thread, started in the turn the list's scroll position jumps, with no render, commit or layout ([ADR-0069](../adr/0069-the-feed-draws-legend-list-with-only-its-own-props.md), `client/.../feed/feed-glide-frame.tsx`). It needs Reanimated's synchronous UI props flags; without them a glide could land a frame after the follow.
- **Shimmer:** one masked gradient moved with a transform over the line, or a whole-line opacity pulse; either is one view and no layout.

## Open questions

- **UI-thread hitches, native memory, device CPU and energy.** Need the USB cable.
- **How much of the fling stall is the dev build.** `expo start --no-dev` against the Debug client (`docs/agents/profiling.md`) would show production-mode JS without a rebuild; not tried on the phone.
- **Reopen after the fixes.** Not measured again on this branch.
- **Why the heap floor rose 50 MB in two minutes.** Needs a longer run on a Release build.
- **Which observer makes `NSTextStorage` wait for the main thread.** No catch-all observer was found in the Pods; it may be UIKit's own.

## Sources

- Crash logs, copied from the device: `Argo-2026-11-28-183606.ips`, `Argo-2026-11-30-195056.ips` (deadlock); `Argo-2026-11-30-181154.ips`, `-192629.ips`, `-192630.ips` (Release build, dyld); `Argo-2026-11-30-194035.ips` (heap sampling); `Argo.cpu_resource-2026-11-30-171645.ips` and `-192449.ips` (53% and 70% CPU over 169 s and 129 s).
- Code: `packages/client/src/query-cache.ts`, `server-cache.ts`, `features/feed/api/feed-query.ts`, `features/feed/api/restore-feed.ts`, `features/feed/hooks/use-session-feed.ts`, `features/conversation/components/conversation-band/`, `features/feed/components/shimmer-sweep.tsx`, `packages/kit/src/primitives/content/markdown/arriving-run.tsx`.
- `react-native-reanimated` 4.7.1, `src/featureFlags/staticFeatureFlags.ts`.
- Issue #2685 and PR #2709.
