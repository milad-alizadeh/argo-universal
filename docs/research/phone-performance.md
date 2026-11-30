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

### 4. The wave bars animate layout props

Each bar's animated style sets `height` and `top` (`conversation-band.tsx`), for about 30 bars. Layout props always go through a commit and a layout pass. Not yet changed: see the plan.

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

## Fix plan, ranked

Expected gains are estimates from the measurements above until an "after" run replaces them.

| # | Fix | State | Expected gain |
|---|---|---|---|
| 1 | Sessions list: keep `agents`, `onRefresh` and each row's tree lane stable | Done on this branch, with a test that fails on the unfixed code | Removes about 95% of row renders (559 → about 19 per 15 s) and most of the 11–15 commits a second; should lift Sessions list scrolling and every other scenario |
| 2 | Arriving text shows at once on iOS and Android | Done on this branch | Removes a render, a commit and a paragraph layout per frame per run; removes the Feed movement the fade caused |
| 3 | Shimmer line holds still on iOS and Android | Done on this branch | Removes a commit and a line layout per frame per shimmering line, and one main-thread text layout per frame from the deadlock |
| 4 | Back falls back to the section's list when nothing is below | Done on this branch, with a test | No red error, no dead Back |
| 5 | Wave bars: draw with transform and colour only, read the spectrum without the JS thread | Not started | Removes about 30 layout updates per frame; makes the waves independent of JS stalls |
| 6 | Turn on `IOS_SYNCHRONOUSLY_UPDATE_UI_PROPS` | Not started; needs a native rebuild | Remaining opacity, transform and colour animations skip the commit entirely |
| 7 | Bound the Feed window held in memory on leaving a Session | Not started | Long reopen first rows from about 2 s toward the 0.4 s a short window measured |
| 8 | Open the Feed at its end with the list's own props; page older history only after it settles | Not started; builds on PR #2774 | Scroll moves on open from 2–3 to 0 |
| 9 | Rebuild and reinstall the Release app; take every later number on it | Not started | About 28% less JS work in daily use, and honest timings |
| 10 | Report the text-measure lock deadlock upstream, with both crash logs | Not started | Removes the hazard itself |

Follow-ups for the animations removed in 2 and 3, once the rest is smooth:

- **Fade:** fade a newly arrived block as one view (opacity on the UI thread), not each run inside a paragraph.
- **Shimmer:** one masked gradient moved with a transform over the line, or a whole-line opacity pulse; either is one view and no layout.

## Open questions

- **UI-thread hitches and native memory.** Need the USB cable.
- **Why the heap floor rose 50 MB in two minutes.** Needs a longer run on a Release build.
- **Which observer makes `NSTextStorage` wait for the main thread.** No catch-all observer was found in the Pods; it may be UIKit's own.

## Sources

- Crash logs, copied from the device: `Argo-2026-11-28-183606.ips`, `Argo-2026-11-30-195056.ips` (deadlock); `Argo-2026-11-30-181154.ips`, `-192629.ips`, `-192630.ips` (Release build, dyld); `Argo-2026-11-30-194035.ips` (heap sampling); `Argo.cpu_resource-2026-11-30-171645.ips` and `-192449.ips` (53% and 70% CPU over 169 s and 129 s).
- Code: `packages/client/src/query-cache.ts`, `server-cache.ts`, `features/feed/api/feed-query.ts`, `features/feed/api/restore-feed.ts`, `features/feed/hooks/use-session-feed.ts`, `features/conversation/components/conversation-band/`, `features/feed/components/shimmer-sweep.tsx`, `packages/kit/src/primitives/content/markdown/arriving-run.tsx`.
- `react-native-reanimated` 4.7.1, `src/featureFlags/staticFeatureFlags.ts`.
- Issue #2685 and PR #2709.
