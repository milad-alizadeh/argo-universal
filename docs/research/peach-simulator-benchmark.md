# Peach against the Apple Simulator and the Android Emulator

Measured 2026-12-31 for ADR-0085, with Argo Universal itself, on one MacBook Pro (18 cores, 48 GB) that other agents were also using. Peach CLI 0.1.4451. Peach's engine updated itself from 0.1.4022 to 0.1.4025 during the day, so iOS is reported for both.

## Findings

- **iOS: Peach needs much less memory and starts about as fast.** With the app settled, 2.3 GB for the device plus 1.9 GB for Peach's shared service, against 11.6 GB for one Apple Simulator. Cold start to the first screen was 9.3 s against 11.3 s, which is too close, and too differently signalled, to call faster.
- **Android: Peach needs much less memory and is much slower.** 2.7 GB against 7.0 GB, but 28.5 s against 14.2 s from cold, and 25.8 s against 4.1 s for the app alone. Same package, Metro, link and ready signal.
- **The first open on Peach is slow.** 284 s on iOS while it compiled the app's native modules, and 39 s again after its engine updated itself.
- **It is not ready for daily use here.** Peach cannot read this app's `app.config.ts`, and cannot open this app from Metro on Android.

## Startup

Argo Universal at `b06ed5520`, development build, debug JavaScript from one Metro with a warm cache. Median of three, with the range. No build time is included. "Device ready" and "first screen" were timed apart, with a 12 s rest between them; the total is their sum.

| | Device ready | Launch to first screen ("Add a Server") | Total |
| --- | --- | --- | --- |
| iOS, Apple Simulator, cold | 3.0 s (2.7–4.4) | 8.3 s (7.5–8.5) | 11.3 s |
| iOS, Apple Simulator, already booted | none | 6.1 s (5.9–6.5) | 6.1 s |
| iOS, Peach 0.1.4025, cold | 2.5 s (2.4–2.6) | 6.9 s (6.7–7.1) | 9.3 s |
| iOS, Peach 0.1.4022, cold | 2.4 s (1.9–2.5) | 9.2 s (9.0–10.0) | 11.6 s |
| Android Emulator, cold | 10.1 s (9.6–10.1) | 4.1 s (4.0–4.1) | 14.2 s |
| Android, Peach's package runtime, cold | 2.7 s (2.6–2.8) | 25.8 s (25.7–27.3) | 28.5 s |

One-time builds, one sample each and not comparable with one another: Peach's iOS native modules 284 s; the Android package with Gradle 235 s, which both Android rows use. The Apple rows use the development build Argo had already cached, and its build was not timed.

## Memory

Megabytes, median of three. The figure is `phys_footprint`, Activity Monitor's "Memory", summed over the process tree about four times a second. "Shared" is what one Mac runs once however many devices are open: Peach's service and compiler, CoreSimulator, or adb. Before launch the device tree is 0 in every cold row, so the settled device figure is also its increase.

| | Device booted, idle | Peak while booting | Peak while launching | First screen | Settled, 30 s later | Shared, settled |
| --- | --- | --- | --- | --- | --- | --- |
| iOS, Apple Simulator, cold | 7,248 | 11,511 | 13,770 | 13,452 | 11,880 | 382 |
| iOS, Peach 0.1.4025 | 1,286 | 1,565 | 3,349 | 3,349 | 2,341 | 1,979 |
| iOS, Peach 0.1.4022 | 1,298 | 1,561 | 3,288 | 2,845 | 2,390 | 2,914 |
| Android Emulator | 6,885 | 6,999 | 7,200 | 7,158 | 7,197 | 5 |
| Android, Peach's package runtime | 1,445 | 1,517 | 3,037 | 3,036 | 2,796 | 63 |

- **An already booted Apple Simulator** held 12,069 before launch and 11,951 settled. The app's own process was about 1,056 of that.
- **Metro**, the same for every row and left out above, held 1.9–2.3 GB.
- **Whole-Mac check** (wired, anonymous and compressor pages, before launch to settled): Android Emulator +5,120, Peach Android +3,972, so the Android saving is smaller by this measure. The Apple Simulator gave +10,945 and +10,289 in two runs; the third gave +3,981 and is not trusted, because a compile was still releasing memory. Peach iOS has no usable figure, because an Apple Simulator was settling beside it.
- **Peach's service grows when it compiles.** It held about 107 MB before this app was compiled, 2.7–2.9 GB after, and 63 MB after it restarted.

A small synthetic app, median of three. The Apple rows were booted already; the Peach Android row ends when the open command returns, an upper bound.

| | Launch to first screen | Settled device memory |
| --- | --- | --- |
| Apple Simulator, already booted | 1.9 s | 8,725 |
| Peach iOS | 5.2 s | 1,442 |
| Android Emulator | 1.5 s | 6,969 |
| Peach Android | 12.4 s | 2,222 |

## What is not comparable

- **First-screen signal on iOS.** On Apple's Simulator the app reports its own first frame. On Peach that request never arrives, so the script asks Peach what is on the screen until the button is there, which adds up to one poll. Both Android rows use the app's own report.
- **Devices.** iPhone 18 Pro on iOS 27.2 against Peach's iPhone 16; Android 17 at 1080 × 2340 against Peach's Android 11 at 720 × 1280.
- **Rendering and system.** Peach replaces the platform's frameworks and runs none of the system's own apps, which is much of the memory it saves.
- **Load.** The first Peach iOS set ran at a load of 13–16, its second at 14–22, the cold Apple set at 5–9 and the Android set at 3–7.
- **The viewer.** These runs had no Argo viewer on Peach. [Video in Argo](#video-in-argo) has the figures with one.

## Using it through Argo

Checked in an isolated Server with this branch's code and Argo Universal, with its `app.config.ts` set aside as in the measured clone: one Session starts on Apple's Simulator, the person picks Peach in the device menu, `simulator.play` opens the app, the Agent and the person each tap, an Agent's tap is refused while the person holds input, the Agent types, and the Session returns to Apple's.

- From a click in Argo's viewer to the first changed picture on Apple's Simulator: 102 and 133 ms. Two samples only, so a check that it responds and not a comparison.
- Typing found a fault. An app that has just opened on Peach loses letters that arrive all at once, so Argo now waits 40 ms between keys.

## Video in Argo

Measured 2027-01-01 in the packaged desktop app, with a small synthetic Expo SDK 58 app on Peach's engine 0.1.4231 and the Mac at a load of 5–12. The Server films the page as ADR-0085 describes. Only pictures that differ from the one before are counted.

| | At the Server | On Argo's own screen |
| --- | --- | --- |
| Motion, different pictures a second | 58.3 (349 in 6 s) | 60.2 in each of three runs |
| Longest gap between them | 35 ms | 42 ms |
| Press to the first changed picture, median | 49 ms (20 presses) | 67, 75 and 74 ms (12 presses each) |
| Slowest press | 98 ms | 110 ms |

- **Without input**: 1,196 pictures in 20 s at the Server, 1,194 of them different. Before Argo kept the page awake, Peach fell to 30 and then 15 a second from six seconds after the last touch.
- **Bandwidth**: 47 kB/s in motion and 19 kB/s when still, when one picture a second is sent.
- **Memory**: 1.9 GB for the whole browser, which is the device and its video encoder together, once with the app still and once in motion.
- **Starting**: 11.4 and 15.5 s from Play to the app's screen, with Metro started in that time and Peach's native modules already compiled.
- Nobody has judged the motion by eye on a physical phone.

## What failed

- **`app.config.ts`.** `peach open` stops with "open failed while reading the app config", still so on 0.1.4025 in this unmodified Checkout. Peach's script reads `require.cache[file].children`, and that list is missing for a TypeScript config loaded by Expo SDK 58. The measured clone had that file set aside; with `APP_VARIANT=development` it only returns `app.json`. Until this is solved, Play on Peach fails in an ordinary Checkout of this repository.
- **Android from Metro.** After 11 minutes: `java.lang.OutOfMemoryError` compiling the Expo Kotlin modules, and `wasm-ld: duplicate symbol: pipe2` for the Nitro and Turbo modules. Opening the Gradle package instead works, and is what the table measures. Argo's backend offers only Peach's iPhone, so neither route is reachable from Argo.
- **Partly supported packages here**, by `peach compat`: expo-widgets, nitro-modules, pager-view, quick-crypto and webrtc. None is needed for the first screen.
- **A bare React Native app with a stricter Podfile did not open.** Peach evaluates the Podfile in its own Ruby, which lacks `File::Stat#owned?`; with that check removed, it refuses the Podfile's call to `/bin/chmod`. Opening such an app needs changes to its Podfile.

## Android support in Peach

Peach offers Android as an [experimental](https://peachsim.com/docs/peach/android) feature. An app built with Gradle, or an `.apk`, [runs on Android 11](https://peachsim.com/docs/peach/platforms) whichever phone is picked. The vendor publishes no Android speed or memory figure. Its [iOS figures](https://peachsim.com/) (597 or 908 MB, 0.95 s) name no metric, process set or app, so they are not compared with ours.
