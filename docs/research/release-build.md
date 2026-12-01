# A Release build on the iPhone: why the old one crashed, and what Release changes

Researched 2026-11-30 and 2026-12-01 on an iPhone 16 Pro (iOS 27.2.1) and an iPhone 17 simulator (iOS 27.2), from `main` at `83eedf036`. Sources are the phone's crash logs, the binaries Expo publishes on npm, a Release build made here, and numbers that build reported about itself. Where something was not measured, it says so.

Short answer: the "Argo Release" App on the phone was built before #2636 and linked a precompiled `ExpoCamera` against an `ExpoModulesCore` it was not built for. `main` already builds the camera from source, so a fresh Release build starts. It now installs beside the development build through an `APP_VARIANT=release` config. Release halves the JS heap, but it does not fix the load of a Conversation: the JS thread was busy 6 to 42 s of each minute and the main thread 22 to 33 s. The fling plan and the Session-open timings did not run on the phone, only on a simulator.

## Why the old Release App crashed

Three crash logs for `dev.argo.app.release` end in dyld before any code runs:

```
Symbol not found: _$s15ExpoModulesCore9AnyModulePAAE11_classTypesSayAA12SharedObjectCmGvgZ
Referenced from: <FF6C8B90-...> Argo.app/Frameworks/ExpoCamera.framework/ExpoCamera
Expected in:     <2A60C77D-...> Argo.app/Frameworks/ExpoModulesCore.framework/ExpoModulesCore
```

The symbol is `AnyModule._classTypes`. The chain behind it:

- Expo SDK 58 links precompiled binaries for the modules that ship one (`EXPO_USE_PRECOMPILED_MODULES` is on by default in the generated `Podfile`). Each package carries them under `prebuilds/output/{debug,release}/xcframeworks/`.
- The two UUIDs in the crash log are the Release binaries inside the npm packages `expo-camera@58.0.14` and `expo-modules-core@58.0.24`, read with `dwarfdump --uuid`. So the App held no stale or duplicated framework. It held the two published binaries, and they do not fit each other.
- `nm -gu` on the camera binary lists `_classTypes` as undefined in both flavours and both slices. `nm -gU` on the `ExpoModulesCore` binary does not define it.
- `_classTypes` first appears in the Swift source of `expo-modules-core@58.0.28` (`ios/Core/ExpoModulesMacros.swift`, `ModuleHolder.swift`, `AppContext.swift`). 58.0.26 does not have it.
- `expo-camera@58.0.14` was published on 28 October, four minutes before `expo-modules-core@58.0.28`, in the release that "rebuilt precompiled iOS binaries against React Native 0.88.1" (its changelog). Its binary needs that core.
- The repo's catalog has `expo: ~58.0.17`, which depends on `expo-modules-core ~58.0.24`, and `expo-camera: ~58.0.14`. `expo install --check` accepts the pair, because `expo@58.0.17` asks for `expo-camera ~58.0.12` and 58.0.14 satisfies that range. Nothing in Expo's tooling checks that a precompiled module was built against the core that is installed.

#2636 (22 November) found the same thing on development builds and added `expo-camera` to `expo.autolinking.ios.buildFromSource` in `apps/universal-app/package.json`. A module built from source compiles against the installed core, so it cannot ask for a symbol that is missing. The App on the phone predates that commit.

Reproduced here: with that entry removed, `pod install` lists `ExpoCamera (58.0.14)` among the precompiled modules, a Release build for the simulator succeeds, and the App dies at launch with the same dyld message. With the entry in place the camera is absent from that list, the App has no `ExpoCamera.framework`, and it starts.

### What to do about the version pair

`buildFromSource` is the option Expo documents for this and it is enough. It can go when the installed `expo` brings `expo-modules-core` 58.0.28 or later (`expo@58.0.21` does). Until then every precompiled Expo module is open to the same failure after a version bump. The check is one command per module: `nm -gu` on its framework against `nm -gU` on `ExpoModulesCore`.

## A Release build beside the development build

A Release build with the development build's bundle id replaces it. `apps/universal-app/app.config.ts` now reads `APP_VARIANT`, the way Expo's own guide for app variants does. With `APP_VARIANT=release` at `expo prebuild`:

| | Development build | Release variant |
|---|---|---|
| Bundle id | `dev.argo.app` | `dev.argo.app.release` |
| Name under the icon | Argo | Argo Release |
| Link scheme | `argo` | `argo-release` |
| `exp+argo` (the link Expo opens a development build with) | claimed | not claimed |

The Xcode project keeps the name `Argo`, so the build commands are the same for both. `docs/agents/profiling.md` has them. The team's wildcard development profile signs the variant, so nothing was added to the Apple account.

To use one or the other, tap its icon. "Argo" is the development build and loads its JavaScript from Metro on the computer. "Argo Release" carries its own and runs with Metro stopped. A link with `argo://` opens the first and one with `argo-release://` the second. Each keeps its own data, so each is paired with a Server by itself.

On the phone both Apps are installed. The Release variant installed over the old crashing App and started. Its first screen was Add a Server; it was connected to the owner's Server by the time the owner used it, which this Session did not do.

## How a Release build was measured

Nothing attaches to a Release App: no Hermes debugger, no dev menu, no `console.log`. The earlier numbers in `docs/research/phone-performance.md` all came through the debugger. For these, a second Release build carried a small patch that is not in this branch:

- A loop in the App looks every 2 s for `Documents/perf-cmd.json`, runs the command in it and appends the result to `Documents/perf-out.jsonl`. `xcrun devicectl device copy to` and `copy from` with `--domain-type appDataContainer` move the two files.
- The fling plan and the Session-open watch are the scripts of the earlier research, taking the Feed's list from a global the Feed sets and the router from `expo-router`.
- One synchronous function added to the `ArgoChannel` module returns the CPU seconds used so far by the calling thread (the JS thread), by the main thread and by the process (`thread_info`, `getrusage`). A window's busy time is the difference between two readings. This replaces the CPU profile's idle share, and unlike a profile it costs nothing while it waits: one timer every 10 s, no frame loop.

Limits:

- The dev numbers had a debugger attached and came from a dev build of the same code. These had neither, so the gap between them is the dev build and the debugger together.
- CPU seconds per thread are exact, but they say nothing about which function used them.
- `xctrace` still drops the phone after about 1.6 s over Wi-Fi, so there is no Time Profiler or Animation Hitches recording.

## What Release changes

### A Conversation still loads both threads

The owner used the Release App by hand for an hour with a Conversation running (00:14 to 01:15), and the App sampled itself in one-minute windows the whole time. Screenshots at the start of each window show what was on screen: mostly the Sessions list with the Conversation's Session in it and six to eight Sessions running, sometimes a Feed. 48 windows were a clean 60 s. Four others ran long and are left out; two of those, taken with the screen locked and the microphone still on, took 148 and 155 s, so iOS held the App's timers for part of them.

| CPU seconds used per minute | Median | Lowest | Highest |
|---|---|---|---|
| JS thread | 10.7 (idle 82%) | 6.0 (idle 90%) | 42.4 (idle 29%) |
| Main thread | 27.0 | 22.1 | 32.6 |
| Whole process | 45.5 | 37.4 | 73.5 |

- The highest JS minute spent 37.1 s of its first 40 s on the JS thread, 9.3 s in each 10 s step, then 5.3 s in the last 20 s. The Feed of the Conversation's Session was on screen and the Agent was answering. That is the JS thread at 93% in a Release build.
- The main thread never dropped under 37% of a minute, on the Sessions list as much as on a Feed. Nothing in a dev profile showed this, because the Hermes profiler only sees the JS thread. What the main thread does in that time is not known from these numbers. The per-frame commits and layouts of `docs/research/phone-performance.md` (causes 4 and 5: the wave bars set `height` and `top`, and Reanimated applies every animated style through a commit) are the candidates. A Time Profiler recording over a cable would name it.
- The process used about three quarters of one core for the whole hour. The battery went from 80% to 69% in 29 minutes with the screen on (23:57 to 00:26, from the screenshots), which fits the warmth the owner reports.

Against the dev build of the same code (`docs/research/phone-performance.md`, "After the fixes on this branch", which is #2784 and so what this Release build holds): its silent minute on a Feed was 12.6 s of JS and its minute with the owner speaking 33.4 s, of which about 9 s was dev-only work. Those were single minutes with the owner holding still; these are minutes of real use, so the two sets are not the same test. The Release median of 10.7 s sits just under the dev build's silent minute, and its worst minute is higher than the dev build's speaking minute. So a Release build does not make a Conversation cheap. The work is in what the App does each frame, not in React's dev checks.

### The JS heap is less than half

| | Release | Dev build |
|---|---|---|
| JS heap in use | 54 to 189 MB | 150 to 480 MB |
| Heap size held | 138 to 357 MB | not recorded |

The lowest reading after a collection, 54 MB, is about a third of the dev build's floor of 150 MB. The size the engine holds rose to 357 MB at 00:25 and came back to about 200 MB.

### Not measured yet

The owner was using the phone, so nothing that scrolls, presses Back or restarts the App was run:

- the fling plan and its blank stills,
- an idle minute on a Feed with no Conversation,
- Session-open timings,
- the same on the Feed rebuild branch (`argo/rapid-meadow-c6f807`), whose measurement build is made and signed.
