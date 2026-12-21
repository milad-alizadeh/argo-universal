# Swift host input and navigation audit

Use Argo Runs for ios-prototype (loopback Metro) and a fresh pair-appearance
(disposable test Server). From tools/mobile-prototype run
`bash ios-input/proof.sh 4101` with the actual Metro port. Stop the owned
Runs afterwards. The script uses the installed iOS runtime frameworks, the
existing development binary at .local/ios-app/App.app/Argo and the shared
Swift compositor in .local/ios-layout. It builds one private probe and boots
no Simulator. Evidence and disposable homes remain private in .local/ios-input.
Do not share the home, logs or layer archives. For an offline review run
`node ios-input/review.mts .local/ios-input/trial-eSSXlU`.

The checkout at 5aa50d24daa231c19b215f358b5b0475c31cd1bc has unchanged
client, kit and universal-app sources relative to aa7a1e6e4763783da22b2242be27a4acd2e4cca9.
The executable SHA-256 is
417aca618f9e807114ee15e29b441a0a01c3daaba1aa4a11924f321d72b5082c.
The source revision of the prebuilt native binary is unverified.

The real app receives an Expo development link and loads through Metro.
UIKit keyboard touches enter and delete a test digit and enter a ticket.
The driver checks React Native's displayed digits after each key. It taps
the visible SwiftUI Address field, uses UIKeyInput for the loopback IP,
changes the last character via selectedTextRange and insertText, restores
it, and appends the disposable port. Registration, the visible approval
alert, dismissal and Sessions are required. No captures during ticket entry.
The driver uses physical screen coordinates for drawer and Back and native
control bounds for Settings and Composer. Tapping the transparent code
field after Address did not restore focus in trial-DU04Zp. This test uses
the app's initial numeric focus. No general IME or hardware-keyboard claim.

Editor.swift accepts a focused non-secure field with a unique keyboard type,
expected prior text and UTF-16 selection. It rejects stale state. Immediate
readback alone failed on the seventh iteration in trial-HhNiIz. The new
combined edit observes equality and caret across two host display callbacks.
The host uses a 60 Hz timer. This is a stability check, not proof of every
React commit. The real registration independently checks the final address.

Appearance.swift supplies local root appearance, completes pending implicit
navigation attachments and dismisses a SwiftUI alert if its original presenter
has been released. A guarded private UIKit method preserves explicitly
requested animated transitions on the active RN stack. Motion.swift records
the real RNSScreen lifecycle and presentation layer positions. The verifier
rejects the earlier instant transition in trial-hoSGA1. The Swift build
uses a private copy to avoid writing accessibility preferences, recognize
key identifiers by selector and omit the extra camera cutout overlay.
The host depends on Apple's private APIs and local Core Animation compositing.
It does not establish independent OS compatibility, GPU frame rates or parity.

## Local measurements

Apple M5 Pro, 48 GiB, macOS 27.2.1, iOS 27.2 libraries. One fresh process
per row, existing binary, warm Metro and OS caches. A scripted TypeScript
driver uses persistent JSON lines. Launch starts at process spawn and ends
when Enter code instead is inspectable. Whole flow includes captures and
excludes build, Server startup, process cleanup, review and model inference.
Each row has 20 warm inspect → select and replace → stable reply → inspect
round trips. Median and nearest-rank p95 are in ms. Small samples, shared
machine and no stock comparison. Native acknowledgement is in-process
work through synchronous mutation. Reply bytes are re-encoded JSON.

| Trial | Launch ms | Flow s | Edit median / p95 | Native ack median | Reply bytes median |
| --- | ---: | ---: | ---: | ---: | ---: |
| [First](../.local/ios-input/trial-eSSXlU/review.json) | 13228 | 23.41 | 38.13 / 40.05 | 2.62 | 197 |
| [Repeat](../.local/ios-input/trial-eQkm26/review.json) | 12057 | 22.43 | 38.57 / 40.62 | 2.69 | 197 |

The shared launcher gained a dyld cache directory setting during this work.
No cache performance inference. [Repeat timings](../.local/ios-input/trial-eQkm26/times.jsonl),
[edits](../.local/ios-input/trial-eQkm26/edits.jsonl),
[Composer](../.local/ios-input/trial-eQkm26/composer.png),
[push](../.local/ios-input/trial-eQkm26/push.json) and
[Back](../.local/ios-input/trial-eQkm26/back.json).

## Switch and focus probes

Use `PROBE_SWITCH=accessibility bash ios-input/proof.sh 4101` for the
extended paired case. In [trial-L8zzeQ](../.local/ios-input/trial-L8zzeQ/review.json)
the driver activated Follow-up suggestions by accessibility, inspected the
UISwitch and accessibility value and checked the local AsyncStorage manifest.
It navigated Back, reopened Composer, checked all three again and restored
the original setting. The two switch crops matched their respective references.
The default-on value became an explicit true in this disposable home.
This tests persistence through navigation only. The off and restore actions
took 31.82 and 19.38 ms through observed storage, one sample each.
The 26.80 s scripted run includes screenshots and four animated transitions.
Both navigation attachments completed with no unbalanced appearance warning.

`PROBE_SWITCH=touch` keeps a separate failing case. The
[center tap](../.local/ios-input/trial-doWdoY/toggle.json) reached the
switch's liquid lens but emitted no valueChanged and left the setting on.
Accessibility activation does not prove this gesture works.

For the unpaired focus check run `node ios-input/drive.mts 4101` after
building the probe, without PROBE_APPEARANCE_RUN or PROBE_SWITCH.
[Trial fw2cN9](../.local/ios-input/trial-fw2cN9/focus-result.json) kept
Address focused after two touches on the code area. The transparent RN
field was absent from all 15 sampled hit paths. An explicit responder
request restored the numeric keyboard and a real key updated the displayed
code in 124.40 ms from that request. This is a separate diagnostic.
