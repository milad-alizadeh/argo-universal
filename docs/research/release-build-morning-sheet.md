# Release build on the iPhone: morning sheet

1 December. The Mac restarted twice and emptied `/tmp`, so the built apps are gone. The phone was not affected.

## On the phone

| App | Bundle id | What it is |
|---|---|---|
| Argo | `dev.argo.app` | Development build. Needs Metro. Untouched. |
| Argo Release | `dev.argo.app.release` | Release build of `main` at `83eedf036` (#2784 in). No Feed rebuild, no native audio module. Has my measurement code, which does nothing unless the Mac sends it a command. |

## Switching

- Tap "Argo Release" for Release. It works with Metro stopped.
- Tap "Argo" for dev. It loads from Metro on the Mac (port 8337).
- Each keeps its own data and pairing.

## A fresh Release build (about 15 minutes)

From `apps/universal-app` on `argo/keen-beacon-1064ec`, with `NODE_PATH` unset:

```sh
APP_VARIANT=release CI=1 pnpm exec expo prebuild --platform ios --no-install --clean
(cd ios && pod install)
cd ios && CI=1 xcodebuild -workspace Argo.xcworkspace -scheme Argo -configuration Release \
  -sdk iphoneos -destination generic/platform=iOS -derivedDataPath ~/.cache/argo-release-beacon/dd \
  -allowProvisioningUpdates DEVELOPMENT_TEAM=47PZ65GHW6 CODE_SIGN_STYLE=Automatic build
xcrun devicectl device install app --device 00008140-000A55CA3C81401C \
  ~/.cache/argo-release-beacon/dd/Build/Products/Release-iphoneos/Argo.app
```

It installs over "Argo Release", keeps its data, and does not touch "Argo".

## Numbers from last night

Your hour of real use with a Conversation running, 48 one-minute samples:

- JS thread: median 10.7 s per minute, 6.0 to 42.4. Dev build: 12.6 silent, 33.4 speaking.
- Main thread: median 27.0 s per minute. Never measured before.
- JS heap 54 to 189 MB, against 150 to 480 MB on dev.
- Release does not fix the Conversation load.

## Only the phone can prove

1. Fling plan on Release: plan time, longest stall, blank stills.
2. Idle and speaking minutes with you holding still.
3. Session-open timings.
4. The same on the Feed rebuild.
5. What the main thread does during a Conversation (cable and Time Profiler).

Items 1 to 4 need the phone unlocked, on the Mac's Wi-Fi, and 20 minutes untouched. No simulator numbers yet.
