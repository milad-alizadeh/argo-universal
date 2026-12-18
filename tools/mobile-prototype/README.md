# Argo · Local mobile simulator prototype

A throwaway prototype: Argo's phone app running on this Mac without an iOS Simulator device or an Android emulator, driven by one JSON-lines agent. It renders with the platforms' own code, not an engine of ours.

| Part | Language | How |
| --- | --- | --- |
| iOS host, [ios-layout](ios-layout/README.md) | Swift | The app's unmodified Simulator build runs as a Mac process on UIKit and SwiftUI from the installed iOS Simulator runtime. The Mac draws its layers off screen |
| Android host, [android-layout](android-layout/README.md) | Kotlin, and the Java listed under Shims | One JVM with Android Studio's Layoutlib: the real Android framework, Jetpack Compose, Expo UI's views and React Native's views. It starts the app's JS itself |
| Protocol, drivers, comparisons, measurements, build steps | TypeScript, run by Node 24 with no build step | `protocol.mts`, `agent.mts`, `ios.mts`, `android.mts`, `picture.mts`, `measure.mts`, `android-layout/build.mts` |
| The app's JS | Hermes on iOS (the app's own). Node on Android, see Shims | |

`ios-input` holds iOS input and appearance checks by the Codex Session that shared this Checkout during the port; its README describes them.

No tracked file in this folder is Rust, Python, Objective-C or C++. The ignored `.local` scratch still holds old ones. What the port removed, and what was lost with it, is in [HANDOFF.md](HANDOFF.md).

## Use

```sh
# Once, and after the app's sources or either SDK change
bash ios-layout/build.sh
bash android-layout/prepare.sh
bash android-layout/argo/launch-cache.sh      # the JDK's class cache for a faster launch; needs the paired phone

# The agent: one JSON request a line on stdin, one answer a line on stdout (protocol.mts)
node agent.mts
{"op":"launch","platform":"android"}
{"op":"launch","platform":"ios","app":".local/ios-release/Build/Products/Release-iphonesimulator/Argo.app/Argo","home":".local/ios-home"}
{"op":"inspect"}
{"op":"tap","name":"button.composer"}
{"op":"screenshot","path":"/tmp/a.png"}
{"op":"stop"}
```

Both platforms take the same requests: `launch`, `check`, `inspect`, `tap`, `hold`, `drag`, `type`, `open`, `wait`, `screenshot`, `stop`.

Pairing needs the `pair-local` Run, an isolated test Server whose home `.local/server.home` survives restarts. `node android-layout/pair.mts` pairs the Android phone by touch through the app's own screens. On iOS, pair by touch in the same way; the pairing stays in the `home` folder given at launch.

Needs: the Workspace's dependencies, Node 24, an Apple Silicon Mac, full Xcode with an iOS Simulator runtime, Android Studio (its JDK, Kotlin compiler and Layoutlib), the Android SDK with platform 36, its sources and an NDK, and a Gradle cache that has built Argo's Android app once. Nothing is downloaded.

## Checks

```sh
node ios-layout/examples.mts          # eleven iOS system controls against a leased Simulator's pictures
node android-layout/compare.mts       # seven Argo pages against an Android emulator's pictures
echo '{"op":"check","platform":"ios"}' | node agent.mts
echo '{"op":"check","platform":"android"}' | node agent.mts
node --test android-state/compose-event.test.mjs
```

The reference pictures are local, in `.local/ios-layout` and `.local/device`. Retake them as the upgrade checklist says.

## Measured against the real simulators

18 December 2026, one run for each platform with both sides in it, on a Mac at the load shown. Reproduce with the commands under each table; `measure.mts` says how each figure is taken. Times are milliseconds, median / 95th percentile.

Both sides are timed the same way: the clock starts when the launch or the touch is sent, and stops when a screenshot shows the expected screen (under 1% of pixels differ from that side's own picture of it, system bars left out). So every figure includes at least one screenshot on that side. The screens are the app's unpaired ones: Add a Server, and Enter code behind its button.

**iOS**: the leased Simulator (iPhone 18 Pro, iOS 27.2) against the iOS host, the same release `Argo.app` on both. Load 5.9 before, 6.1 after.

| | Real iOS Simulator | This simulator |
| --- | ---: | ---: |
| App start to first screen, 5 starts | 3418 / 3575 | 2987 / 3352 |
| Tap to next screen, 24 taps | 954 / 1034 | 1012 / 1037 |
| Screenshot, 20 | 384 / 1381 | 332 / 339 |
| Memory: sum of resident sizes | 19,140 MiB in 277 processes | 686 MiB in 3 processes |
| Memory: sum of footprints | 12,475 MiB | 190 MiB |

- Cold boot is left out: a Session may not boot a Simulator device, so the real side cannot be measured. The Simulator side's app start is on a device that is already booted. This simulator has no device to boot, so its app start is also its cold start.
- Taps take the same time on both sides because both wait for iOS's own push animation and a screenshot. The real side's tap is sent through Argo's `simulator.tap`.
- The Simulator's memory is the booted device: `launchd_sim` for that device and everything under it, the app included. Simulator.app and CoreSimulator's services are not counted. Resident sizes count a shared page once for each process; footprints are what Activity Monitor shows.

```sh
# udid from Argo's simulator.lease; the release build from xcodebuild -configuration Release -sdk iphonesimulator
node measure.mts ios <udid> .local/ios-release/Build/Products/Release-iphonesimulator/Argo.app <session id>
```

**Android**: an Android emulator (API 37, 786 x 1704, 4 cores, 2 GB, headless) with the release APK of Argo `1dd85ba48`, against the Android host running that revision's sources. Load 5.2 before, 10.1 after; the emulator itself raises it.

| | Real Android emulator | This simulator |
| --- | ---: | ---: |
| Cold boot to first screen | 12,649 (boot 11,485, once, then app start 1164) | 1686 |
| App start to first screen, 5 starts | 1164 / 1256 | 1686 / 1869 |
| Tap to next screen, 24 taps | 466 / 612 | 110 / 126 |
| Screenshot, 20 | 90 / 102 | 27 / 28 |
| Memory: sum of resident sizes | 7176 MiB in 2 processes | 540 MiB in 3 processes |
| Memory: sum of footprints | 7091 MiB | 433 MiB |

- With the emulator already booted, the real app starts faster than this simulator does: 1.16 s against 1.69 s. This simulator has no device to boot, so its cold start is its app start.
- The emulator's tap is `adb shell input tap` and its screenshot `adb exec-out screencap -p`, the usual way to drive it. The tap starts a process inside the device each time.
- The two sides do not run the same binary: the emulator runs the release APK on Hermes, this simulator runs the same revision's sources with the JS on Node.

```sh
# an AVD of your own (docs/agents/android-emulator.md), a free port, the release APK of the pinned revision
node measure.mts android <avd> 5580 .local/argo-1dd85ba48-preview-arm64.apk
```

## Upgrading Xcode or the Android SDK

Nothing names a version of Xcode or iOS. On Android the versions are in three places, listed below.

**Xcode or an iOS runtime**

1. `bash ios-layout/build.sh`. It builds against the selected Xcode's Simulator SDK; a compile error is a public API that changed.
2. `echo '{"op":"check","platform":"ios"}' | node agent.mts`. It names every private UIKit, Core Animation or BackBoard name the new runtime lacks. Each is one line in `ios-layout/Private.swift`, with what breaks without it. No other file can look a private name up.
3. `ios.mts` picks the newest installed runtime that has the phone. `PHONE_RUNTIME` and `PHONE_DEVICE` pick another.
4. Lease a Simulator on the new runtime, retake the references with `node ios-layout/reference.mts <udid> light <kinds>` and `dark`, then `node ios-layout/examples.mts`. A share above the table in [ios-layout/README.md](ios-layout/README.md) points at the control that changed.
5. `node measure.mts ios ...` if launch time matters: the five-second wait described in `ios-layout/Clock.swift` is the kind of thing a new runtime can bring back.

**Android Studio, Layoutlib or the Android SDK**

1. `bash android-layout/prepare.sh`. A compile error is in a file that reaches into Layoutlib or the framework.
2. `echo '{"op":"check","platform":"android"}' | node agent.mts`. It names every Layoutlib and framework internal that `android-layout/Internals.kt` lists and the installed ones lack. The Java files under Shims use more internals than that list covers; they fail at compile time instead.
3. The versions: `android-36` in `android-layout/argo/run.sh` and `compose/build.sh` (the SDK platform), the library versions at the top of `libs` in `android-layout/build.mts` (they must be the ones Argo's Android build resolves), and the pinned Argo revision in `pin.sh` and `android.mts`.
4. `bash android-layout/argo/launch-cache.sh`, then `node android-layout/compare.mts`. Every page should stay at 0.000%.
5. A new React Native: `android-layout/build.mts` takes a few methods out of React Native's sources by their signatures and stops with the file's name when one has changed shape.

## Shims

What is not Swift, Kotlin or TypeScript, and why it stays.

- **Java, 17 files** in `android-layout` (`LayoutHost`, `ComposeHost`, `ActivityContent`, the `react/` and `svg/` folders and four small ones). They are not converted yet; that is the next step of the port, with routing their reflection through `Internals.kt`. Some may have to stay: a file that reaches a package-private member must be Java or Kotlin in that same package, and this was not checked file by file.
- **Shell, 14 files** (and two in `ios-input`): build scripts that call `swiftc`, `kotlinc`, `javac` and `clang++` with the right paths, and the two Run commands. No logic beyond "rebuild when an input changed".
- **React Native's Yoga, in C++**, built for the Mac by `android-layout/react/yoga.sh` from React Native's own sources. None of it is ours.
- **Node for Android's JS**. The JS runs React and React Native's Fabric renderer in Node and sends view trees to the JVM. Hermes was not tried: the Mac build of Hermes in the repo would need JNI glue in C++ and host functions for everything Node gives the bridge now. See the handoff.
- **`.mjs` files**: the JS bridge for Android (`bridge.mjs`, `fabric.mjs`, `android-layout/argo/kit`, and the folders `arena`, `input`, `lifecycle`, `navigation`, `permissions` that it imports). They are JavaScript, not TypeScript, and still carry code for paths that were removed.
- **iOS**: none. Swift names C symbols for dyld's interpose table with `-enable-experimental-feature Extern`; if a later Swift drops that, the fallback is one C file with the same nine pairs.

## Limits

One app at a time and one phone size on each platform. No camera, notifications, sound or other system services. Android draws no status bar, gesture bar or soft keyboard. iOS limits are in [ios-layout/README.md](ios-layout/README.md). The iOS host loads Apple's frameworks from the Simulator runtime and calls private methods in them; whether that is acceptable is an open question in the handoff.
