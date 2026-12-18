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
| `Server.m` | Screen size, scale, safe area, the island's place, local drawing contexts, an always-active scene, immediate presentations, the screen keyboard, camera "not asked yet" |
| `Clock.m` | A 60 Hz display for `CADisplayLink` and UIKit's update cycle |
| `Events.m` | Starts UIKit's own touch pipeline and run loop modes |
| `Touch.m` | Touch-screen events, typing, the list of controls |
| `StatusBar.m` | UIKit's own status bar view, the island and the home bar |
| `App.m` | Launches the app's delegate and scene, obeys orders on stdin |
| `Keychain.m` | A keychain in the app's home folder |
| `Composite.m` | Mac tool: layer archives to a PNG |
| `phone.py`, `agent.py` | Python driver and the JSONL agent |
| `Controls.swift`, `Host.swift`, `Reference.swift` | Ten system controls and the keyboard, for comparing with a real Simulator |
| `run.py`, `reference.py`, `compare.py` | Draw them here, picture them on a leased Simulator, count differing pixels |
| `argo.py` | Walks Argo's own menus, alert and sheet by touch |

## Use

```sh
bash build.sh
python3 run.py light list menu context alert actions sheet wheel dates fields bars keyboard
python3 compare.py menu-light alert-light        # needs reference pictures
python3 agent.py                                 # then JSON lines, see its docstring
python3 argo.py <App.app/Argo> <home> <metro port> <picture folder>
```

`reference.py <udid> light <kinds>` takes the reference pictures. Pass only the UDID that Argo's `simulator.lease` returns.

For Argo: the app is a development build for the iOS Simulator, copied out of a device's app container. Start the `ios-prototype` Run (Metro) and the `pair-local` Run (an isolated test Server). `home` is any empty folder; pairing is done once by touch and is kept there, until the `pair-local` Run restarts: it makes a new Server each time.

## Measured, 17 and 18 December 2026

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
| Date pickers | 0.001% | 0.001% |
| Text fields | 0.000% | 0.000% |
| Navigation bar, large title, search bar | 0.381% | 0.693% |
| Keyboard over a text field | 0.883% | 0.909% |

The remaining differences are not explained yet, except two. The bars row is the search field, one point lower here. The keyboard row is what its services add on a phone: capital letters at the start of a sentence, the three suggested words and the dictation key. Its shape, keys, glass and emoji key match.

Argo's real development build, by touch: pairing with the test Server, Sessions, the filter menu, the drawer, Settings with scrolling, the Appearance and Auto-compact menus, the Server page, the Unpair alert, New Session and the Attach sheet, in light and dark. The leased Simulator's Argo is not paired, so only Add a Server and Enter code were compared with it, by eye: they agree, including Argo's own fault there (below).

On a Mac at load 50 to 100, with the dev build loading from Metro: process ready in 9 to 13 s, Sessions shown in 18 to 45 s, a tap to the next screen 1.1 to 2.9 s, a picture 0.4 to 0.7 s, memory footprint 1.1 GB. These are not the figures of a release build or a quiet Mac; neither was measured.

## Not there

- The keyboard's services. UIKit draws the keyboard in this process and its keys take touches, but no keyboard service runs: no automatic capitals, no suggested words, no autocorrection, no dictation key. Only the English keyboard was tried.
- Apple's home bar. iOS 27 shows it for about 2 s when an app opens and for a moment after a touch at the bottom edge, and hides it otherwise; it is also hidden under the keyboard. The host follows that rule except at launch, and its bar is a plain grey one, because the Mac's renderer does not draw MaterialKit's backdrop filter.
- The battery is drawn with an outline; the Simulator's is solid. The clock shows the Mac's time.
- The camera, photos, files, notifications, haptics, sound and every other system service. The camera reports "not asked yet".
- `identifierForVendor` is nil.
- Motion is not compared. A picture waits for animations to end, for at most 5 s. Animations without an end (a blinking cursor, glass that follows another layer) do not count.
- One app at a time, one screen size (iPhone 18 Pro).
- It depends on private UIKit symbols and methods of iOS 27.2. Another runtime version will need the names checked.

## Fault found in Argo

On Enter code, the six code boxes sit under the navigation title, in the status bar's area. The leased Simulator shows the same, so it is the app's and not the host's.
