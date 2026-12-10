# A Release build on the iPhone

Researched 2026-11-30 and 2026-12-01 on an iPhone 16 Pro (iOS 27.2.1) and an iPhone 17 simulator, from `main` at `83eedf036`.

Short answer: the old "Argo Release" App crashed because it was built before #2636. A fresh Release build starts, and installs beside the development build with `APP_VARIANT=release`. Release halves the JS heap. It does not make a Conversation cheap.

## Why the old Release App crashed

- dyld stopped it at launch: `Symbol not found: AnyModule._classTypes`, wanted by `ExpoCamera`, expected in `ExpoModulesCore`.
- Expo SDK 58 links precompiled binaries for some modules. The two UUIDs in the crash log are the published Release binaries of `expo-camera@58.0.14` and `expo-modules-core@58.0.24`.
- `_classTypes` first appears in `expo-modules-core@58.0.28`. The camera binary was built against that. The repo has 58.0.24, which comes with `expo@58.0.17`.
- `expo install --check` accepts the pair. Nothing checks that a precompiled module fits the installed core.
- #2636 (22 November) builds `expo-camera` from source (`expo.autolinking.ios.buildFromSource`), which fixes it. The App on the phone was older.
- Reproduced on a simulator: without that entry the Release build dies with the same dyld message, with it the build starts.
- The entry can go once `expo` brings `expo-modules-core` 58.0.28 or later (`expo@58.0.21` does).

## The Release variant

`APP_VARIANT=release` at `expo prebuild` (`apps/universal-app/app.config.ts`) sets the bundle id `dev.argo.app.release`, the name "Argo Release" and the link scheme `argo-release`. Build commands are in `docs/agents/profiling.md`. Since #3182 and this rename, that variant is the production App: bundle id `app.argo.production`, named "Argo Production", same `argo-release` scheme. Both Apps still claim `exp+argo`, the link Expo opens a development build with.

## Phone numbers

The owner used the Release App by hand for an hour with a Conversation running. The App sampled its own threads in one-minute windows; 48 were a clean 60 s.

| CPU seconds per minute | Median | Lowest | Highest | Dev build |
|---|---|---|---|---|
| JS thread | 10.7 | 6.0 | 42.4 | silent minute 12.6, speaking minute 33.4 |
| Main thread | 27.0 | 22.1 | 32.6 | not measured |
| Whole process | 45.5 | 37.4 | 73.5 | not measured |

- The JS thread reached 93% for 40 s while the Agent answered with the Feed on screen.
- The main thread is busy 37% to 54% of every minute, on the Sessions list as much as on a Feed. Dev profiles could not see that thread. What it does there is not known.
- JS heap in use: 54 to 189 MB, against 150 to 480 MB on the dev build.
- Battery: 80% to 69% in 29 minutes.
- With the screen locked the microphone stayed on but timers ran late: two windows took 148 and 155 s.

The dev numbers are from `docs/research/phone-performance.md`, taken as single minutes with the owner holding still, so the two sets are not the same test. The raw sample files were lost when the Mac restarted; these are the figures computed from them.

## Not measured

The owner was using the phone, then turned it off:

- the fling plan and its blank stills,
- an idle minute on a Feed with no Conversation,
- Session-open timings,
- the same on the Feed rebuild (`argo/rapid-meadow-c6f807`),
- what the main thread does during a Conversation (needs a cable and Time Profiler).

## How it was measured

Nothing attaches to a Release App. A second Release build carried a patch that is not in this branch: it reads a command file from the App's Documents folder (`devicectl device copy to`), and one native function returns the CPU seconds used by the JS thread, the main thread and the process (`thread_info`, `getrusage`).
