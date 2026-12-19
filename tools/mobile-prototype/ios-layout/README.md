# iOS host: real UIKit, no Simulator device

Runs an unmodified iOS Simulator build of an app in an ordinary Mac process and draws it off screen. Menus, alerts, sheets, pickers, fonts and metrics are iOS's own, because UIKit and SwiftUI themselves draw them. Nothing here is drawn by AppKit, and no Mac window opens.

This replaces the Mac-drawn iOS path (`../swift`, `../surface.m`, `../run.sh --composer`), which compiled Expo's Swift for macOS and so showed Mac pop-up buttons and windows.

## What it is, plainly

- **It uses Apple's framework binaries.** The process loads UIKit, SwiftUI and Core Animation from the iOS 27.2 Simulator runtime installed with Xcode (`DYLD_ROOT_PATH`). It is not a clean-room UIKit. What is ours is the host around them. This is the same bargain as the Android path, which runs Android's own framework from Layoutlib.
- **No Simulator device or Simulator app runs.** Nothing is booted, and CoreSimulator's services (SpringBoard, BackBoard, the render server, the privacy service) are absent. The host stands in for the few answers UIKit needs from them.
- **The app is not changed.** `libPhone.dylib` is inserted into the app's process and takes the place of `UIApplicationMain`.
- **It never talks to the Mac's WindowServer.** Layers are archived in the iOS process and drawn by a separate Mac tool with `CARenderer` and Metal.

## Parts

| File | Does |
| --- | --- |
| `Private.swift` | The one list of private names the host uses, the only way to look one up, and the check that reports which a runtime lacks |
| `Server.swift` | `Device` (the phone's numbers), screen size, scale, safe area, the island's place, local drawing contexts, an always-active scene, immediate presentations, the screen keyboard, camera "not asked yet" |
| `Clock.swift` | A 60 Hz display for `CADisplayLink` and UIKit's update cycle |
| `Events.swift` | Starts UIKit's own touch pipeline and run loop modes |
| `Touch.swift` | Touch-screen events, typing, the list of controls |
| `StatusBar.swift` | UIKit's own status bar view, the island and the home bar |
| `App.swift` | Launches the app's delegate and scene, obeys orders on stdin |
| `Keychain.swift` | A keychain in the app's home folder |
| `Composite.swift` | Mac tool: layer archives to a PNG. Stays up and draws one picture a line |
| `../protocol.mts`, `../ios.mts`, `../agent.mts`, `../picture.mts` | The agent protocol, the driver that finds the runtime and starts the host, the JSONL agent, and picture comparison |
| `Controls.swift`, `Host.swift`, `Reference.swift` | Ten system controls and the keyboard, for comparing with a real Simulator |
| `examples.mts`, `reference.mts` | Draw them here and count differing pixels; picture them on a leased Simulator |
| `walk.mts` | Walks Argo's own menus, alert and sheet by touch |

Everything is Swift or TypeScript. The host has no Objective-C or C: method replacement goes through the Objective-C runtime's C functions from Swift, and dyld's interpose table is a Swift `@section` constant.

## Use

```sh
bash build.sh
node examples.mts                      # all eleven, light and dark, each compared with its reference
node examples.mts dark menu --marks    # one, and a picture of where it differs
node ../agent.mts                      # then JSON lines, see ../protocol.mts
node walk.mts <App.app/Argo> <home> <metro port> <picture folder>
echo '{"op":"check","platform":"ios"}' | node ../agent.mts   # private names the runtime lacks
```

`node reference.mts <udid> light <kinds>` takes the reference pictures. Pass only the UDID that Argo's `simulator.lease` returns.

For Argo: the app is a development build for the iOS Simulator, copied out of a device's app container. Start the `ios-prototype` Run (Metro) and the `pair-local` Run (an isolated test Server). `home` is any empty folder; pairing is done once by touch and is kept there, until the `pair-local` Run restarts: it makes a new Server each time.

## A new Xcode or iOS runtime

Nothing names a version. `build.sh` builds against the selected Xcode's Simulator SDK. `../ios.mts` asks `xcrun simctl list runtimes -j` and runs on the newest installed iOS runtime that has the phone; `PHONE_RUNTIME=27.2` (a version or an identifier) picks another, and `PHONE_DEVICE` another phone.

What can break is a private name. All of them are in `Private.swift`, each with what stops working without it, and no other file can look one up: a name that is not in the list stops the host with "add ... to Private.swift". At every start the host prints each listed name the runtime lacks, and `check` returns them:

```json
{"ok":true,"report":{"runtime":"Version 27.2 (Build 24B8117)","names":100,"missing":[]}}
```

After an upgrade:

1. `bash build.sh`. A compile error means a public API changed.
2. `echo '{"op":"check","platform":"ios"}' | node ../agent.mts`. For each missing name, find what replaced it (`xcrun dyld_info -exports` or `-objc` on the framework in the runtime root, or lldb on the leased Simulator) and change the one line in `Private.swift` and its caller.
3. Lease a Simulator on the new runtime, `node reference.mts <udid> light <kinds>` and `dark`, to retake the reference pictures.
4. `node examples.mts`. Shares should stay at or below the table under "Measured". A higher share points at the control whose name or metric changed.
5. Another phone than iPhone 18 Pro: change `Device` in `Server.swift` (size, scale, safe area, corner, island), `screen` in `../ios.mts`, and retake the references on that phone.

## Shims

None in another language. Two things to know:

- **The interpose table needs `-enable-experimental-feature Extern`**, so that Swift can name a C symbol (`@_extern(c, "UIApplicationMain")`) without a thunk; dyld needs the symbol itself. It works in Swift 6.4. If a later Swift removes it, replace the `@section` constants in `App.swift`, `Events.swift`, `Clock.swift` and `Keychain.swift` with one C file holding the same nine pairs.
- **`Clock.swift` stands in for `usleep` and `mach_continuous_time` until the app has launched.** QuartzCore waits five seconds for a render server at the first use of `UIScreen`; with these two the wait takes no real time. Both are public symbols, so `check` cannot tell if a new runtime waits in another way: watch the app start time in `measure.mts`.
- **Two private selectors live outside `Private.swift`**: `_presentMenuAtLocation:` and `_performWithoutDeferringTransitions:` in `Controls.swift`, which is also compiled into the reference app for the real Simulator and so cannot use the host's list. `Composite.swift` runs on macOS and uses its `CAPackage` class and the `sourceLayer` key.

## Measured, 17 and 18 December 2026

Measured again on 18 December after the host was rewritten in Swift: every share is the same as before.

Share of pixels that differ from a leased iPhone 18 Pro on iOS 27.2 by more than 12 of 255, leaving out the status bar and home bar rows:

| Control | Light | Dark |
| --- | ---: | ---: |
| Grouped list, toggle, slider, segmented control | 0.000% | 0.000% |
| Pull-down menu | 0.004% | 0.195% |
| Context menu | 0.000% | 0.000% |
| Alert | 0.064% | 0.000% |
| Action sheet | 0.064% | 0.000% |
| Sheet with fields and stepper | 0.002% | 0.000% |
| Wheel picker | 0.000% | 0.072% |
| Date pickers | 0.002% | 0.002% |
| Text fields | 0.000% | 0.000% |
| Navigation bar, large title, search bar | 0.381% | 0.693% |
| Keyboard over a text field | 0.883% | 0.909% |

The remaining differences are not explained yet, except two. The bars row is the search field, one point lower here. The keyboard row is what its services add on a phone: capital letters at the start of a sentence, the three suggested words and the dictation key. Its shape, keys, glass and emoji key match.

Argo's real development build, by touch: pairing with the test Server, Sessions, the filter menu, the drawer, Settings with scrolling, the Appearance and Auto-compact menus, the Server page, the Unpair alert, New Session and the Attach sheet, in light and dark. The leased Simulator's Argo is not paired, so only Add a Server and Enter code were compared with it, by eye: they agree, including Argo's own fault there (below).

Speed and memory against the leased Simulator, side by side: [README](../README.md), "Measured against the real simulators".

## Not there

- The keyboard's services. UIKit draws the keyboard in this process and its keys take touches, but no keyboard service runs: no automatic capitals, no suggested words, no autocorrection, no dictation key. Only the English keyboard was tried.
- Apple's home bar. iOS 27 shows it for about 2 s when an app opens and for a moment after a touch at the bottom edge, and hides it otherwise; it is also hidden under the keyboard. The host follows that rule except at launch, and its bar is a plain grey one, because the Mac's renderer does not draw MaterialKit's backdrop filter.
- The battery is drawn with an outline; the Simulator's is solid. The clock shows the Mac's time.
- The camera, photos, files, notifications, haptics, sound and every other system service. The camera reports "not asked yet".
- `identifierForVendor` is nil.
- Motion is not compared. A picture waits for animations to end, for at most 5 s. Animations without an end (a blinking cursor, glass that follows another layer) do not count.
- One app at a time, one screen size (iPhone 18 Pro).
- It depends on 100 private UIKit, Core Animation and BackBoard names, tried on iOS 27.2 only. "A new Xcode or iOS runtime" above says how to check them on another.
- `type` does not reach a SwiftUI text field's binding (Argo's Address field keeps its placeholder); touching the keyboard's keys does. The Objective-C host behaved the same.

## Fault found in Argo

On Enter code, the six code boxes sit under the navigation title, in the status bar's area. The leased Simulator shows the same, so it is the app's and not the host's.
