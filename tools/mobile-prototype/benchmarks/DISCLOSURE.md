# Argo Settings to Composer through the Expo Button

17 December 2026. Apple M5 Pro, 18 cores, 48 GiB, arm64 macOS 27.2.1. Independent Rust/AppKit host with a local Server over loopback. The checkout had moved to aa7a1e6e4763783da22b2242be27a4acd2e4cca9. [pin.sh](../pin.sh) extracts the Universal App entry and sources, client, kit and contracts sources from 1dd85ba48ed250626aad988ad9d94e4f1f8be156 into a private directory. It checks the lockfile and selected transport sources against that revision and rebuilds the Node transport bundle. Dependencies, Swift build inputs and E2E test Server come from the existing local setup. The isolated Apple control checkout is at 1dd85ba48. No Apple timings are included here.

Run in tools/mobile-prototype on the existing paired [test Run](../PAIRED.md), with Follow-up suggestions initially off for the movie. Each invocation creates a separate local source snapshot. The first command reconnects to the private test Device and captures its own window, toggles on, restores off, restarts and verifies the saved value. It also performs the existing 50-action regression. The second command measures fresh app processes without screenshot calls.

```sh
bash pin.sh node proof-pair.mjs --retained
ARGO_ONLY=1 bash pin.sh python3 benchmarks/roundtrip.py 5
```

[Settings](../.local/matched/disclosure-8vZPi8/paired-settings.png) · [Before](../.local/matched/disclosure-8vZPi8/paired-before.png) · [After](../.local/matched/disclosure-8vZPi8/paired-after.png) · [Movie](../.local/matched/disclosure-8vZPi8/paired.mp4) · [Events](../.local/matched/disclosure-8vZPi8/paired-trace.json) · [Times](../.local/matched/disclosure-8vZPi8/paired-times.json). Window capture is asynchronous and variable-rate. The earlier fresh-pair movie was re-encoded from its preserved 26 frames after the first retained run reused its destination. Retained recordings now go into their own directories.

## What ran

The [Settings adapter](../settings.mjs) loads SettingsListScreen. The earlier flattened page buttons have been removed. The application supplies SettingsPages, SettingsFieldGroup and field-link.ios.tsx. Expo's Button/index.tsx creates the native view. The [Swift build](../swift/build.sh) compiles the installed @expo/ui 58.0.22 Button.swift and ButtonProps.swift unchanged. The [host](../swift/Disclosure.swift) mounts an NSHostingView per button. An agent tap targets a measured row and posts mouse events to the local window. The Swift button action returns its action index to Rust. The JS bridge emits topButtonPress on the mounted Fabric tag. The application calls useNavigate and hands /settings/composer to the restricted router. The agent trace and all five replays require that order. No route command is sent by the driver.

The host selects the compact Settings root after its authenticated queries. Only the Composer destination is enabled, identified by its current title. The [row adapter](../disclosure.mjs) supports one title, optional SF Symbol and value, spacer and disclosure. It passes those children through a SwiftUI environment slot. It substitutes the title, text and stack primitives. Missing custom system symbols are omitted. It ignores most styling modifiers and uses fixed row geometry, system typography, a light appearance and host-managed disabled state. Rows remount on redraw. No claim of UIKit list layout, phone touch behavior, VoiceOver, mobile glass, full Expo module registration or full Fabric mounting. Other existing shims remain as described in [paired proof](../PAIRED.md).

## Measurements

The [dedicated agent](../.local/matched/swift-button-9az5c0fz/trace.jsonl) took 482.446 ms from launch request to Settings, 0.140 ms to inspect and 40.171 ms from tap to enabled Auto-compact, including 0.294 ms to acknowledgement. It received 765 bytes. The two separate window captures took 299.837 and 251.936 ms. One agent run, no isolated model inference time.

[Replays](../.local/matched/roundtrip-kje3huou/samples.jsonl) · [Callback trace](../.local/matched/roundtrip-kje3huou/button-1.json) · [Three foreground cycles](../.local/matched/scene-1eod6_2q/argo.jsonl). Five of five passed. As in the [input protocol](INPUT.md), the client clock includes IPC and response parsing, excludes model time and build, with uncontrolled cache warmth. Button ack measures event enqueue. The state boundary requires the mounted Auto-compact picker. Inspection reads committed semantics. The five-trial p95 is the maximum. Inspection groups four reads per process. Local compilation was concurrent, so these are descriptive measurements.

| Step | n | Ack median ms | State median ms | State p95 ms |
| --- | ---: | ---: | ---: | ---: |
| Process start to Settings | 5 | — | 521.941 | 663.617 |
| Foreground | 5 | 1.768 | 25.882 | 33.445 |
| Inspect Settings | 20 | — | 0.051 | 0.081 |
| Composer | 5 | 0.168 | 38.056 | 42.923 |
| Follow-up suggestions on | 5 | 0.653 | 6.622 | 7.172 |
| Restore off | 5 | 0.206 | 4.151 | 4.537 |
