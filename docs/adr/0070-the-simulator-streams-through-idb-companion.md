# The Simulator streams through idb_companion, one per device

Owner-approved decision, 2026-12-02, for the Simulator preview of #2609 and #2623. It builds on [ADR-0063](0063-a-checkout-runs-its-app-from-checked-in-run-configurations-in-terminals-the-server-owns.md), whose Consequences left an in-app preview as later work. The spike behind it ran on Xcode 27.2 with idb_companion 1.7.8, on an iPhone and an iPad Simulator.

## Decision

- **Transport.** The Server Device runs one `idb_companion` per Simulator, on its own Unix socket, with `--udid` and without `--headless`. The Engine speaks idb's gRPC protocol to it from a small Node client that loads `idb.proto` pinned at the `v1.7.8` tag, not main (main's `HIDText` is unknown to the 1.7.8 binary). There is no Python `idb` client and no per-Checkout setup.
- **Local only.** `idb_companion --grpc-port` binds every interface (`TCP *:port`, checked with `lsof` on 1.7.8), so Argo never uses it. Each companion listens on a Unix domain socket (`--grpc-domain-sock`) in a short `0700` folder under `/tmp/argo-<uid>/` named `<server pid>-<udid hash>-<nonce>` (a socket path holds under 104 bytes on macOS), which also removes any free-port race and gives each start a folder of its own. A companion is ended with SIGTERM, then SIGKILL after two seconds, and a companion left by a Server that has since died is found by the pid in its folder name and ended, and a live Server's are never touched.
- **Video.** H264 at 30 fps, about 2 Mbps with motion. A viewer that connects gets a keyframe first, because the companion sends the parameter sets in its first frame. The frames travel to Apps over the Server's existing authenticated channel (an Operation's async stream), never a second port.
- **Input.** (A person's input is live touch under the proposed amendment below.) Taps and canned swipes only. The protocol has one touch point and no move events, so a live drag is sent as one `HIDSwipe` and there is no true multi-touch. A canned pinch exists in the protocol and is not offered.
- **Ownership.** The Server owns the Simulator's lifecycle: it boots, lists and shuts down devices through `simctl`, and it never touches a device it did not open for the Checkout. Killing a companion never shuts a device down, which is why `--headless` is off.
- **Shutdown is not Stop.** Shutting down a Simulator and stopping a Run are separate actions on separate surfaces. Closing the viewer, losing the connection or switching devices leaves the Run and the previous Simulator running.
- **One device at a time.** The App shows one Simulator. Switching leaves the previous one booted.
- **Control.** Input has one holder, the Agent or the person. A touch or click from a person takes it at once and the Agent's input is refused until the person hands back explicitly. Nothing hands back by timeout.
- **No Metro needed for an installed build.** An installed standalone build opens straight from its bundle id. A Metro-backed app with no Metro Run leads the person to the Run's Play action (Play itself belongs to #2625).

## Considered options

- **XCUITest and `simctl`.** `simctl` has no tap, swipe or stream, and `recordVideo` writes a file. A polling XCUITest bundle can tap, but it has no live frames and a slow setup. It stays the documented fallback if idb_companion breaks on an Xcode update.
- **MJPEG.** Works, but 35 to 60 Mbps at 30 fps. Rejected for the channel.
- **`--headless` companions.** Rejected: the device's life would follow the companion, and a viewer closing would shut a device other people use.

## Consequences

- The Server Device needs Homebrew's `idb_companion`. It loads Apple's private frameworks, so each Xcode update can break it. The fallback above is the way out.
- (Under the proposed live touch amendment below, a phone sends a live finger path; still no pinch.) A phone cannot send a live finger path or pinch. Direct touch on the phone means taps and swipes the App turns into one request each.
- Android joins the same selector later through its own transport.

## Device skin (2026-12-03, proposed, pending the owner's approval)

The preview draws the device's own chrome, the skin Simulator.app draws, round the live screen. Apple's skin artwork is licensed for use with Xcode, so, as with SF Symbols ([ADR-0019](0019-icons-are-native-symbols.md)), none of it is committed, bundled or stored: not in the repo, the App, the Storybook build or any fixture.

- **Read at runtime.** The Server finds the device's type with `simctl`, reads its `profile.plist` for a chrome identifier (the `chrome_map.plist` by model identifier when the profile names none), then `chrome.json` and the PDFs in `/Library/Developer/DeviceKit/Chrome/<name>.devicechrome`. The screen size comes from the device type's `capabilities.plist`.
- **Drawn on the Server.** The PDFs are drawn into one transparent PNG, three pixels to a point, by AppKit through `osascript -l JavaScript`, which every Mac has. The App gets the PNG, its size and the screen rectangle with its corner radius from `simulator.skin`, and holds it for the session (it never changes for a device). Nothing is written to disk but one temporary file, removed at once.
- **Untrusted input.** The device type's folder must sit inside the CoreSimulator profile folders (the system's or the selected Xcode's), a chrome identifier must match Apple's `com.apple.dt.devicekit.chrome.<name>` and artwork names are plain file names, so nothing resolves outside Apple's folders. A malformed file is no skin.
- **Fallback.** With no skin (no Xcode chrome, an unknown device, any failure) the preview draws the plain frame it had before. The stream never waits on the skin.
- **Storybook** draws the plain frame, or a neutral placeholder chrome Argo drew itself.
- **Not yet.** The side buttons are part of the picture; they are not pressable.

## Proposed amendment: Opening the Simulator (pending Milad's approval)

Opening the Simulator starts or reuses the Run when one configured app is available.
If more than one app is available, the Simulator opens and the person can use the device or Play an app from Runs.
If discovery finds only scripts or app folders, opening the Simulator does not save a Run Configuration.
The Simulator has no app chooser.
With no app found, as for a native Swift app, the Simulator is still offered when the Checkout has an Xcode project, workspace or Swift package, or holds a device: it opens the device for the Agent to build and install on, and only Play needs an app.

## Proposed amendment: Live touch (2026-12-08, pending Milad's approval)

This replaces the **Input** decision above and the Consequence that a phone cannot send a live finger path (#3134).

- **A person's finger is sent live.** The App sends `simulator.touch` for each phase as it happens: down, every move while the finger is down, and up. A pointer that only hovers sends nothing. The Server keeps one idb `hid` stream open for the touch, writes a touch press DOWN at the first point and at each move, and UP when the finger lifts. idb_companion runs each event as it reads it, and a DOWN at a new point while the finger is down moves it: idb's own `HIDSwipe` is built from the same events. Drag and scroll follow the pointer, with momentum, long press and edge swipes, on idb_companion 1.7.8 with no new binary and no helper of Argo's own.
- **No finger is left down.** A new press lifts a finger still down where it last was, a move or up with no finger down is dropped, and a finger with no event for 15 seconds is lifted, so a viewer lost mid-drag does not keep the device's input.
- **Still one touch point.** There is no pinch or multi-touch. `simulator.touch` is the person's alone; an Agent keeps `simulator.tap` and `simulator.swipe`. Input holding is unchanged: a person's touch takes input.
- **Sent in order.** The App sends one touch at a time and waits for each to land, since the Server runs calls side by side; while one is on its way only the newest move waits, so a slow link drops stale moves rather than queueing them.
- **Video is unchanged.** Measured on idb_companion 1.7.8 with an iPhone 18 Pro Simulator (1206 by 2622): asking for 2, 6, 10 or 16 Mbps gave 1.2 to 1.5 Mbps (2 Mbps while scrolling) every time, and `compression_quality` changed nothing either, so the companion ignores both. Its frames at full size are sharp, still and mid-scroll. The blur was the App's: the canvas held the screen's size in points (402 pixels wide), so a Retina display stretched it again, and a browser draws a video frame with one bilinear sample per pixel, which breaks up text when it shrinks more than twofold. The canvas now holds one pixel per screen pixel of the box it is shown in (`devicePixelRatio`), and the frame is halved until one last draw shrinks it by less than half.
- **Checked first.** idb_companion's newer v1.8.0 has no touch-move event either, and its stream already moves a held finger. AXe (GPL-3.0 since 2.0.4) uses the same FBSimulatorControl HID path, behind a line protocol on stdin. Radon IDE's simulator-server is closed source and its licence forbids redistribution. serve-sim adds its own Swift helper and MJPEG video. None gives more than the companion Argo already runs.
