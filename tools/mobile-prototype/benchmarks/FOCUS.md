# Argo manual pairing and focus

17 December 2026, Apple M5 Pro, 18 cores, 48 GiB, macOS 27.2.1. Argo application sources from 1dd85ba48ed250626aad988ad9d94e4f1f8be156 via [pin.sh](../pin.sh). The surrounding checkout is aa7a1e6e4763783da22b2242be27a4acd2e4cca9. See [source boundary](DISCLOSURE.md) and [transport](../PAIRED.md).

From tools/mobile-prototype with the isolated pair-local Run ready and installed toolchain, run the following. The first command registers a new local test identity. The other two leave the Server pairing list unchanged.

```sh
PROBE_SURFACE=1 bash pin.sh node proof-pair.mjs --new-phone
bash pin.sh bash -ec 'for n in 1 2 3 4 5; do python3 benchmarks/first-screen.py; done'
bash input/check.sh
```

## First successful capture with new input path

[Settings](../.local/matched/focus-1qRvB5/paired-settings.png) · [Composer before](../.local/matched/focus-1qRvB5/paired-before.png) · [After](../.local/matched/focus-1qRvB5/paired-after.png) · [Six captures, 0.4 s](../.local/matched/focus-1qRvB5/paired.mp4) · [Callbacks](../.local/matched/focus-1qRvB5/paired-trace.json) · [Times](../.local/matched/focus-1qRvB5/paired-times.json)

One unpaired process reached Add a Server in 555.44 ms. The local driver requested a fresh invitation, switched fields, entered the exact loopback address, entered the ticket through six RN changes, pressed Connect and waited for approval. The owner verified the test claim before allowing it. Total through actionable Settings was 713.085 ms including the initial launch. The trace includes an authenticated system.info response. The host chooses Settings after connection. Composer took 40.69 ms through the real Expo Button and scoped router adapter. Follow-up suggestions changed from on to off in 6.665 ms. A new process reconnected in 511.55 ms, verified the value and ran 50 alternating taps, ending off. Median 3.009 ms, nearest-rank p95 3.474 ms, one session with correlated samples. These are command through semantic reply, not frame presentation. The driver checked the stored value on disk.

Two previous test identities paired before capture failed. The system window screenshot returned “could not create image from window”. The first surface capture produced identical switch images despite changed semantics and was rejected. The accepted run uses NSView bitmap capture and disables SwiftUI animation for the switch only in PROBE_SURFACE mode. The changed pixels above threshold 20 were confined to x 506–586, y 242–282 on the 786 × 1520 surface. The movie records snapshots on demand with actual request times, excluding pairing secrets. It provides no animation or display cadence measurement.

## Agent input trials

The agent accepts focus with target address or code and conditions on the focus node. [App source](../../../packages/kit/src/primitives/fields/code-field/code-field.tsx) supplies grouping, digit filtering, onFocus, onBlur and the focused box. [Adapter](../input/code.mjs) maps the numeric TextInput to a restricted Fabric host node and reads back the actual box text and focus class. Two RN RCTUITextField instances use the installed RCTBackedTextInputDelegateAdapter against the small host UIKit implementation. Address edits use the window field editor. The Code overlay receives local digit key events via the host NSView and dispatches topChange through ReactFabric after the RN delegate accepts the edit. Focus reports the app cursor state after the responder transition. Only the guarded two-field agent flow was tested. The layout, boxes and focus outline are host drawn. The host does not implement the complete RCTTextInputComponentView, iOS keyboard, autocorrection, autofill, accessibility focus, arbitrary manual focus changes or keyboard insets.

[Focused code](../.local/matched/unpaired-w4nlweld/enter.png) · [Address](../.local/matched/unpaired-w4nlweld/address.png) · [Two test digits](../.local/matched/unpaired-w4nlweld/digits.png) · [Native and Fabric events](../.local/matched/unpaired-w4nlweld/events.txt)

Five fresh processes. Each used one persistent pipe, no ticket or submission. Raw [1](../.local/matched/unpaired-a3izp4hq/trace.jsonl) · [2](../.local/matched/unpaired-3vdstgd1/trace.jsonl) · [3](../.local/matched/unpaired-n1aw0dep/trace.jsonl) · [4](../.local/matched/unpaired-0pzdq0gn/trace.jsonl) · [5](../.local/matched/unpaired-w4nlweld/trace.jsonl). Medians below start at the client before dispatch. Ack ends on receipt of the last Rust dispatch acknowledgement in the adapter. State ends at parsed full tree after paint. Bytes include the JSON line delimiter. Screenshots, build, model and external dispatch excluded. OS caches uncontrolled.

| Operation | Ack ms | State ms | Reply bytes |
| --- | ---: | ---: | ---: |
| Launch | — | 410.873 | 394 |
| Enter code instead | 0.139 | 8.239 | 577 |
| Focus Address | 4.491 | 12.219 | 582 |
| Type address | 5.402 | 8.293 | 595 |
| Focus Code | 1.796 | 2.844 | 591 |
| Type two test digits | 3.007 | 4.101 | 609 |

[Apple comparison](APPLE.md) lost two digits on the first address attempt and did not regain code focus. These are material differences. Stock used screenshot inspection and Argo lease guards. There is no matched speed ratio or Android result.

## Independent driver and regressions

The dedicated matched driver ran the unpaired flow separately. [Address](../.local/matched/agent-empty-code-m4vghbab/address.png) · [Returned focus](../.local/matched/agent-empty-code-m4vghbab/returned.png) · [Trace](../.local/matched/agent-empty-code-m4vghbab/trace.jsonl) · [Callbacks](../.local/matched/agent-empty-code-m4vghbab/events.txt). Single action-to-tree observations were 12.333 ms to enter the form, 13.470 ms to focus Address, 14.179 ms for the address, 4.078 ms to restore Code focus and 0.056 ms for inspection. The initial launch sample includes the agent prompt wait and is excluded. Address persisted, Code was empty, its first box regained the focus class. No visible Address caret or software keyboard. No inference about submit availability from button color.

Arena Mobile 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3 was rebuilt on the Mac host after the shared changes. [Profile](../.local/matched/guest-menu-8kmxqmy9/Home-menu.png) · [Language & Region](../.local/matched/guest-menu-8kmxqmy9/Language-row.png) · [Back to Profile](../.local/matched/guest-menu-8kmxqmy9/Back-to-Profile.png) · [Back to Home](../.local/matched/guest-menu-8kmxqmy9/Back-to-Home.png) · [Trace](../.local/matched/guest-menu-8kmxqmy9/trace.json). Both return images matched their initial captures byte for byte. See [guest configuration](MENU.md). The separate three-cycle navigation hook test retained controller 24, dismissed 212, 270 and 328, and saw 42 draw samples per transition. These are host draws. Search, typing rookie, clearing and returning Home passed.

```sh
python3 benchmarks/menu-capture.py
python3 arena/search-test.py
python3 arena/stack/check.py
```
