# Paired Auto-compact menu

Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156 on the independent arm64 Mac host, M5 Pro, macOS 27.2.1. [Dedicated worker trace](../.local/matched/picker-f0b6v66b/events.jsonl) · [Before](../.local/matched/picker-f0b6v66b/before.png) · [Selected](../.local/matched/picker-f0b6v66b/selected.png) · [After relaunch](../.local/matched/picker-f0b6v66b/persisted.png) · [Restored](../.local/matched/picker-f0b6v66b/restored.png)

With an existing paired [private fixture](../PAIRED.md), run `python3 benchmarks/picker.py` from tools/mobile-prototype. The [driver](picker.py) verifies the private Run, refuses a pre-existing custom selection and uses only the test app UI. It launches four processes, one at a time. Choose 50k, reopen and check 50k, reopen to restore Agent default, then reopen to check the default. It verifies all seven tags, an unchanged Follow-up suggestions setting, two Swift selections, two Fabric callbacks, and byte-identical screenshot pairs. If interrupted, check the private fixture before reuse. No live user Server or account is involved.

## Executed path

[Composer Auto-compact row](../../../packages/client/src/screens/settings/composer/auto-compact-row.tsx) supplies the options, labels and caller. The host [selects the menu drawing](../picker.mjs) using Argo's narrow and kind functions. The actual [iOS MenuPicker](../../../packages/kit/src/primitives/fields/field-picker/field-picker-menu.ios.tsx) renders installed Expo Picker, Slot and Text JS components. The [host bridge](../frame.mjs) passes text and tag slots to the Swift implementation. The [build](../swift/build.sh) compiles the unchanged @expo/ui 58.0.22 ios/Picker/PickerView.swift with SHA-256 fd7129408d465a2ba084ed13fd7d6a76454974751e1fa96ed07800a64f500c98.

The agent reads the tag list in picker.auto-compact, then sends `{"op":"choose","target":"picker.auto-compact","value":"50000"}`. [Swift bindings](../swift/Picker.swift) post an in-window mouse click, verify the actual NSMenu contains the submitted labels, cancel tracking and perform the unique enabled menu item's action. Expo's SwiftUI onChange dispatches its selected string. Rust forwards the index to the JS renderer, which dispatches topSelectionChange. The [real hook](../../../packages/client/src/screens/settings/composer/use-auto-compact.ts) updates the query cache on successful mutation via the paired channel. A fresh process fetches the setting again from the local Server. The test restores it with tag default.

## Measurements

| Trial | Select ack / response ms | Restore ack / response ms |
| --- | ---: | ---: |
| [Initial native action](../.local/matched/picker-zx4tvykv/events.jsonl) | 0.333 / 328.018 | 0.222 / 301.298 |
| [Repeat with callback checks](../.local/matched/picker-aa3mlkfo/events.jsonl) | 0.326 / 303.276 | 0.259 / 298.072 |
| [Dedicated worker](../.local/matched/picker-f0b6v66b/events.jsonl) | 0.389 / 308.339 | 0.335 / 306.431 |
| Median, n=3 | 0.333 / 308.339 | 0.259 / 301.298 |

Intervals begin with the local Python request. Ack ends when the adapter reads Rust's signal after mouse event enqueue. Response ends on the requested committed semantic value. Screenshots and model time are separate. With only three samples the nearest-rank p95 would be the maximum. The earlier [failed NSPopUpButton experiment](../.local/matched/picker-qo3z76w3/events.jsonl) returned unsupported and left the default intact.

## Fidelity boundary

The standard menu runs on macOS SwiftUI. Host-specific pieces include the FieldGroup connection, plain RowTitle only, modifier and slot decoding, string-only selection model, Expo event sink, NSHostingView and programmatic menu item activation. The desktop layout and timing cannot establish iOS menu appearance, touch behavior, accessibility, hardware or Android equivalence. Screenshots show settled states only. One paired menu is supported. Nonpaired component demos retain their old JS picker adapter. See [stock availability](STOCK.md).
