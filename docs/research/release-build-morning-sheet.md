# Release build on the iPhone: morning sheet

Written 1 December, 12:30. The Mac restarted twice this morning (11:16 and 12:19) and emptied `/tmp` each time, so the apps I had built there are gone. What is on the phone was not affected. This sheet is also in the repo, at `docs/research/release-build-morning-sheet.md` on branch `argo/keen-beacon-1064ec`.

## What is on the phone

Two apps, side by side. Neither replaces the other.

| App on the Home Screen | Bundle id | What it is |
|---|---|---|
| Argo | `dev.argo.app` | The development build. Needs Metro on the Mac. I never launched it or changed which Metro it uses. |
| Argo Release | `dev.argo.app.release` | The Release build: its own JavaScript inside, no Metro, no dev menu. The one you tested last night. |

## What is in "Argo Release"

- `main` at `83eedf036`. That includes the phone performance PR (#2784).
- Not in it: the Feed rebuild (`argo/rapid-meadow-c6f807`, Legend List 3.9.2) and the native voice-wave levels module.
- Plus my measurement code, which is not for merge. Every 2 s it looks in the app's Documents folder for a command file. It does nothing unless one arrives, and only the Mac can send one, over a cable or the same Wi-Fi. It also accepts a pair link (`argo-release://pair?...`).
- It is connected to your Server. It also knows a throwaway Server I ran on the Mac for the simulator, which no longer exists. If it shows up as unreachable, remove it under Settings, Servers.

## Switching between the two

- Release: tap "Argo Release". It works with Metro stopped.
- Dev: tap "Argo". It loads from Metro on the Mac (the main checkout's Metro is on port 8337). If it shows the launcher, pick the server from the list.
- Each app keeps its own data and its own pairing.
- Links: `argo://...` opens the dev app, `argo-release://...` opens the Release app.
- From the Mac, with the phone unlocked:
  ```sh
  xcrun devicectl device process launch --device 00008140-000A55CA3C81401C dev.argo.app.release
  xcrun devicectl device process launch --device 00008140-000A55CA3C81401C dev.argo.app
  ```

## Putting a fresh Release build on the phone

The built apps were in `/tmp` and are gone, so this is a build of about 15 minutes. From `apps/universal-app` on branch `argo/keen-beacon-1064ec` (it has `app.config.ts`; `main` does not yet), in a shell where `NODE_PATH` is unset:

```sh
APP_VARIANT=release CI=1 pnpm exec expo prebuild --platform ios --no-install --clean
(cd ios && pod install)
cd ios && CI=1 xcodebuild -workspace Argo.xcworkspace -scheme Argo -configuration Release \
  -sdk iphoneos -destination generic/platform=iOS -derivedDataPath ~/.cache/argo-release-beacon/dd \
  -allowProvisioningUpdates DEVELOPMENT_TEAM=47PZ65GHW6 CODE_SIGN_STYLE=Automatic build
xcrun devicectl device install app --device 00008140-000A55CA3C81401C \
  ~/.cache/argo-release-beacon/dd/Build/Products/Release-iphoneos/Argo.app
```

It installs over "Argo Release" and keeps its data and pairing. It does not touch "Argo". Signing used the team's wildcard profile last night and needed nothing from you. For the Feed rebuild in a Release app, run the same from a checkout of `argo/rapid-meadow-c6f807` with `app.config.ts` copied in.

## Why the old Release app crashed

Expo ships `expo-camera` 58.0.14 with a precompiled binary built against `expo-modules-core` 58.0.28. The repo has 58.0.24, which lacks one symbol that binary needs, so iOS refused to start the app. `main` has built the camera from source since #2636 (22 November); the app on the phone was older. I rebuilt the crash on a simulator from the old setting and got the same dyld error, and the fixed build starts on the simulator and on the phone.

## Phone numbers from last night (Release, iPhone 16 Pro)

While you used the Release app by hand with a Conversation running (00:14 to 01:15), the app sampled itself in one-minute windows. 48 clean windows:

| CPU seconds used per minute | Median | Lowest | Highest | Dev build (earlier) |
|---|---|---|---|---|
| JS thread | 10.7 | 6.0 | 42.4 | silent minute 12.6, speaking minute 33.4 |
| Main thread | 27.0 | 22.1 | 32.6 | never measured |
| Whole process | 45.5 | 37.4 | 73.5 | never measured |

- Release does not fix the Conversation load. The JS thread hit 93% for 40 s while the Agent answered with the Feed on screen.
- New: the main thread is busy 37% to 54% of every minute during a Conversation, on the Sessions list as much as on a Feed. The dev profiles could not see that thread.
- JS heap in use: 54 to 189 MB, against 150 to 480 MB on the dev build.
- Battery: 80% to 69% in 29 minutes (23:57 to 00:26).
- With the screen locked the microphone stayed on, but the app's timers ran late: two one-minute windows took 148 and 155 s.

The raw sample files were in `/tmp` and are lost. These figures are the ones I computed from them last night.

## What only the phone can prove

None of these ran, because you were using the phone and then turned it off:

1. The fling plan on Release: how long the 13.8 s plan takes, the longest stall, and how many stills show blank Feed. Dev build: 28.9 to 50.5 s, stalls up to 4.3 s, 3 of 16 stills blank.
2. An idle minute on a Feed with no Conversation, and a minute with you speaking while holding still. Dev build: 12.6 s and 33.4 s of JS.
3. Session-open timings on Release. Dev build: first rows after 1.5 to 2.5 s for a long Feed held in memory.
4. The same three on the Feed rebuild.
5. What the main thread does for 27 s of every Conversation minute. That needs a cable and a Time Profiler recording.
6. Heat and battery over a longer run.

For 1 to 4 the phone needs the measurement build (it has it), to be unlocked and on the same Wi-Fi as the Mac, and about 20 minutes untouched. Say the word and I run them.

## Simulator numbers

Running now. They will be added here and in `docs/research/release-build.md`. A simulator runs on the Mac's processor, so its numbers only compare one build with another. They are not phone numbers.
