# Paired Argo on offscreen iOS frameworks

## Development client audit after the Swift port

The shared [iOS host](../ios-layout/README.md) now uses Swift. The
instrumented app.sh path depends on the earlier Objective-C entry points
and Python protocol. layout.sh extracts only those probe dependencies
from local revision 5ca41f0f4 into a private cache. It leaves ios-layout
untouched. The full client uses the installed iOS 27.2 frameworks and
private UIKit completion hooks. It cannot establish independent framework
compatibility or stock OS behavior.

Start the isolated ios-prototype Metro and pair-appearance Server through
Argo Runs. Use the Metro port from Run status. From tools/mobile-prototype
with the existing development binary and owner bundle prepared, run

```sh
PROBE_APPEARANCE_RUN=1 bash ios-argo/app.sh --metro 4101 --pair --trace --require-appearance --picker --motion-capture
```

Run `python3 -B ios-argo/review.py TRIAL` and `python3 -B ios-argo/motion.py TRIAL`
on the printed trial directory. Stop owned Runs afterwards. The disposable
Server has a separate home, port and marker. The paired audit checks
attachment, approval dismissal and attachment again in order. Missing
markers or either unbalanced warning fail the check.

[18 December trace](../.local/native-argo/app-p5d7_clm/trial-pyes91k_/times.json) ·
[Ordered audit](../.local/native-argo/app-p5d7_clm/trial-pyes91k_/appearance-order.json) ·
[Composer](../.local/native-argo/app-p5d7_clm/trial-pyes91k_/composer.png) ·
[Back](../.local/native-argo/app-p5d7_clm/trial-pyes91k_/back-motion.png)

One fresh app home. No relaunch. Zero warnings. Composer acknowledgement
68.434 ms, observed 333.968 ms. Final Back acknowledgement 68.220 ms,
observed 587.551 ms. All four animated transitions passed lifecycle and
directional checks. Settings before and after, selected and reopened picker
state, and original and restored Composer each matched exactly in RGB.

[Denied camera and keyboard comparison](../.local/native-argo/app-6td97172/trial-pk9itedh/stock-pixels.json)
uses a process-only denial fixture. The real app form still overlaps both
edges by 100 and 18 points. Archived Apple captures reproduce the overlap.
Both keyboard states differ by at most three RGB levels in the keyboard band.
Status icons still differ.

## Earlier component-only path

From tools/mobile-prototype run `bash ios-argo/test.sh` with the isolated
pair-local Argo Run ready and the prototype phone already paired. Requires
Apple silicon, Xcode and the installed iOS 27.2 runtime. The script compiles
only the probe and the offscreen compositor. It lists installed runtimes,
never selects or boots a device. Each test writes a private local directory
under .local/ios-argo with raw.json, layer archives, PNGs and phone.log.

## What passed on 17 December 2026

Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156, Apple M5 Pro. Four loops
per appearance, one captured then three warm without screenshots. The script
selects Composer, changes Follow-up suggestions, restores it and goes Back.
The app must send both enabled controls before the driver proceeds. It checks
the React value against UISwitch, checks controller appearance and removal,
requires an image change and byte-identical PNGs on restoration and return.
A final push presents Auto-compact through UIButton.performPrimaryAction.
The menu must be an iOS context menu and change the image. No option selected.

[Light trace](../.local/ios-argo/flow-y6hiixi3/raw.json) ·
[Dark trace](../.local/ios-argo/flow-_0nslwo6/raw.json) ·
[Before](../.local/ios-argo/flow-y6hiixi3/composer.png) ·
[Changed](../.local/ios-argo/flow-y6hiixi3/changed.png) ·
[Returned](../.local/ios-argo/flow-y6hiixi3/returned.png) ·
[Light menu](../.local/ios-argo/flow-y6hiixi3/menu.png) ·
[Dark menu](../.local/ios-argo/flow-_0nslwo6/menu.png)

| Warm action | Light ack / state ms | Dark ack / state ms |
| --- | ---: | ---: |
| Composer | 0.23 / 61.14 | 0.21 / 63.23 |
| Toggle on | 1.09 / 8.51 | 1.48 / 8.55 |
| Restore | 1.08 / 8.74 | 1.18 / 8.60 |
| Back | 16.15 / 25.68 | 16.46 / 19.09 |

Medians of three per cell. Too few for meaningful tails. Both numbers
start at the scripted action. Ack includes the native event and JSON reply.
State includes sending the event to Node and reading the next matching
native mount after the app reply. Response sizes 81–146 bytes per native
reply. Process start to first inspectable Settings including layer export
was 5764 / 6061 ms, one each, with the Server running. Build, runtime
lookup, offline PNG compositing and model time excluded. No hardware tap,
display latency, sustained FPS, OS boot or stock comparison inferred.

## Boundary

The pinned JS entry, paired.mjs connection to the local Server, app settings
code and StackRouter supply the state. The probe compiles unchanged installed
Expo Button, PickerView and ToggleView Swift files. It extracts only local
props, event and slot contracts from the existing Swift adapters. A small
SwiftUI List and UIHostingController map the serialized rows to those controls.
The Servers value is suppressed. Missing custom symbols are omitted and
unwired destinations are disabled. The agent invokes the mounted SwiftUI
button configuration, sends UISwitch.valueChanged and pops UINavigationController.
UIKit calls viewDidAppear, viewDidDisappear and didMove. The navigation
delegate didShow was absent. No gesture injection or RN Screens binary.

This lane depends on Apple's simulator frameworks and private interfaces.
ios-layout supplies a local scene, substituted display, clock and event
services, local CA contexts and an archive bridge to a Mac Metal renderer.
No Mac UI is shown. Transitions are unanimated. No independent UIKit
implementation, full Expo native module registration, OS services, status
bar, native-stack parity, accessibility parity or matched Liquid Glass proof.
The older desktop host remains separate. This probe does not enable desktop
fallback for iOS requests.

A decoded RGB comparison at 1206 × 2622 found all changes exceeding 64
in any channel inside x=[915,1104), y=[489,573) for both appearances,
the switch bounds. At threshold 12 the changed area was 0.391% in light
and 0.392% in dark. These are within-run changes, independent of any
stock reference.

## Auto-compact selection and Server round trip

The extended test now opens Auto-compact and sends the mounted menu's enabled
UIAction through UIButton.sendAction after dismissing the context menu.
This invokes SwiftUI and the unchanged Expo PickerView selection callback.
The driver forwards the resulting index to the app. The pinned
use-auto-compact.ts hook updates the cache on mutation success. A second
Node process starts with a fresh QueryClient, authenticates to the same
private Run and reads the setting independently. Back and reentry must
show the saved value. The driver then opens the menu again, checks the
checkmark, restores the original Agent default and reads it from another
fresh process. The proof expects Agent default initially. An exceptional
cleanup via the bridge is recorded as a failure.

On reentry the closed UIButton title already reads 50k tokens while the
unpresented menu still reports Agent default in selectedElements. UIKit
refreshes it when presented. The check uses titleLabel on the closed button
and selectedElements on the open menu. The selected and reopened PNGs
matched byte for byte, as did the original and restored images.

| Dec 17, M5 Pro | Native callback | App reply and native remount | Independent read |
| --- | ---: | ---: | ---: |
| [Light selection](../.local/ios-argo/flow-6fjlztde/raw.json) | 7.61 | 112.44 | 671.53 |
| Light restore | 7.13 | 42.71 | 637.70 |
| [Dark selection](../.local/ios-argo/flow-fn_iaxny/raw.json) | 9.82 | 86.98 | 670.71 |
| Dark restore | 7.65 | 108.55 | 806.50 |

Milliseconds, one sample each. Callback and remount start at the open
menu's choose command. Remount includes layer export. Independent read
starts at new process launch. Software actions only, no simulated HID
taps or model time. [Selected](../.local/ios-argo/flow-6fjlztde/selected.png)
and [reopened menu](../.local/ios-argo/flow-fn_iaxny/selected-menu.png).

## Paired development client on the iOS framework host

This is a separate path from the component harness above. The existing
app.argo.dev executable has SHA-256
`417aca618f9e807114ee15e29b441a0a01c3daaba1aa4a11924f321d72b5082c`.
Its native Git revision is unknown. The checkout supplying the Hermes Metro
bundle and isolated Server is `aa7a1e6e4763783da22b2242be27a4acd2e4cca9`.
The app requests apps/universal-app/index.bundle. No source replacement for
the drawer, Settings, Composer or the channel. The host runs Apple's installed
iOS 27.2 simulator libraries in a local process, without booting a device.
It depends on those libraries and private symbols. It is neither an independent
UIKit implementation nor proof on stock iOS.

With pair-local and ios-prototype ready through Argo Runs, supply the actual
ios-prototype port. From tools/mobile-prototype run
`bash ios-argo/app.sh --metro 4111 --pair --trace --require-appearance --picker`. Requires the existing private
development app in .local/ios-app/App.app and .local/owner.cjs. The command
builds only host code. It prints a private app directory and trial. For
a new app process on the same Server use e.g.
`python3 ios-argo/app.py --metro 4111 --resume app-yhe47h29`.
The marker guards against reusing a Device with a new Server. The private
owner rejects a registration that predates submission. It spends no ticket
outside the loopback Run and requires the waiting alert before allowing.
All evidence and test secrets stay under .local. Do not publish this directory.

The app uses its own SwiftUI accessibility activation for Enter code and
Connect. Field focus uses becomeFirstResponder and typing uses UIKeyInput.
The host provides an artificial scene, foreground lifecycle, display and
safe area, timer clock, local layer contexts, HID event injection, unavailable
dictation, private plist SecItem storage and status bar overlay. CARenderer
exports window archives offscreen. No secure hardware, system keyboard,
SpringBoard or physical display timing is proven. The code boxes overlap
the top inset and the first pairing run exposed a lingering alert. Relaunch
was required for the following historical proof. See the same-process test below for the current path.

[Pairing timings](../.local/native-argo/app-yhe47h29/trial-crnj3xm5/times.json)
and [relaunch timings](../.local/native-argo/app-yhe47h29/trial-f27374vg/times.json)
are separate. On the relaunch the driver injected 60 ms stationary contacts
through UIEventFetcher at the drawer button, Settings row, Composer row
and Back. The screen checks used the app accessibility tree. One scripted
trial on the M5 Pro, ms from command to injection acknowledgement and first
observed predicate, excluding subsequent animation wait and PNG export.

| Action | Ack | Observed |
| --- | ---: | ---: |
| New process to paired Sessions | 10341.923 | 22793.430 |
| Drawer | 70.542 | 605.185 |
| Settings | 69.971 | 3096.587 |
| Composer | 80.865 | 2547.504 |
| Back | 69.398 | 155.656 |

Launch includes runtime lookup and development bundle loading. Launch ack
is host ready. The original Back predicate only required the Composer row.
[Settings](../.local/native-argo/app-yhe47h29/trial-f27374vg/settings.png)
and [returned](../.local/native-argo/app-yhe47h29/trial-f27374vg/returned.png)
were byte-identical, with
[Composer](../.local/native-argo/app-yhe47h29/trial-f27374vg/composer.png)
in between. No model, stock timing, or speed comparison.

Use --trace for RNSScreen callbacks and presentation-layer samples, --switch
for the injected switch contact or --ax-switch for the distinct accessibility
action. Review with `python3 ios-argo/review.py TRIAL_DIRECTORY`.
The trace checks require completed appearance and disappearance. A separate
[contact attempt](../.local/native-argo/app-yhe47h29/trial-6g89sl6f/toggle-frames.json)
timed out waiting for the accessibility value to change. Its Composer trace
recorded viewWillAppear without viewDidAppear and no horizontal displacement.
Do not infer a working animated push from endpoint screenshots.

### Reopen and restore on the full app

[Trial times](../.local/native-argo/app-yhe47h29/trial-c_wpmlti/times.json)
from --trace --ax-switch on the same private app home. The host
also forwarded a root appearance transition at key-window presentation.
Settings to Composer used a touch (68.751 ms ack, 510.214 ms observed).
SwiftUI accessibility activation on Follow-up suggestions took 1.055 ms
to acknowledge and 36.384 ms to observe the value changing from 1 to 0.
Touch Back, reopen, check 0, activate again, check 1 and touch Back passed.
The restoration took 0.904 ms to acknowledge and 27.977 ms to observe.
These are individual samples before screenshot capture, not p95 estimates.

[On](../.local/native-argo/app-yhe47h29/trial-c_wpmlti/composer.png) ·
[Off](../.local/native-argo/app-yhe47h29/trial-c_wpmlti/changed.png) ·
[Reopened](../.local/native-argo/app-yhe47h29/trial-c_wpmlti/reopened.png) ·
[Restored](../.local/native-argo/app-yhe47h29/trial-c_wpmlti/restored.png)

The first and last PNGs match, as do the middle pair. This proves
navigation reentry, not durability across an app restart. The stricter
review.py fails on missing viewDidAppear for this run. --trace records
without requiring the callbacks inline. Add --require-appearance to
stop at the first missing callback. The 21 sampled timer ticks during
Composer had a 17.009 ms median interval, not a GPU frame measurement.

### Completed appearance callbacks on the paired app

The outer React Native navigation controller remained in UIKit appearance
state 1 while its Expo host was at 2. At a run-loop boundary the prototype
now ends that pending attachment once on the mounted navigation container,
only with an appeared host and no transition coordinator. It uses private
UIKit state on this runtime. UIKit and RNSScreen deliver the child callbacks.
The trace wraps original implementations, records touch paths and samples
presentation coordinates on a host timer. A missing MaterialKit settings
object would abort home-indicator creation. The probe excludes this overlay
when detected and reports it at build time. The status clock is missing.

From tools/mobile-prototype with the same private Runs and home:

```sh
bash ios-argo/app.sh --metro 4111 --resume app-yhe47h29 --trace --require-appearance --ax-switch
python3 ios-argo/review.py .local/native-argo/app-yhe47h29/trial-xzan_dum
```

For new trials use the printed directory for the second command. The
[raw samples](../.local/native-argo/app-yhe47h29/trial-xzan_dum/times.json)
are a single scripted run on the shared Mac. It took 37.729 s to first
inspectable paired Sessions in a new process. This is not an OS boot.
[Settings](../.local/native-argo/app-yhe47h29/trial-xzan_dum/settings.png)
to [Composer](../.local/native-argo/app-yhe47h29/trial-xzan_dum/composer.png)
took 73.077 ms to acknowledge and 399.390 ms to observe the target.
The switch [changed](../.local/native-argo/app-yhe47h29/trial-xzan_dum/changed.png)
via accessibility in 31.109 ms, persisted on
[reentry](../.local/native-argo/app-yhe47h29/trial-xzan_dum/reopened.png),
and [restored](../.local/native-argo/app-yhe47h29/trial-xzan_dum/restored.png)
in 25.068 ms. Final [Back](../.local/native-argo/app-yhe47h29/trial-xzan_dum/returned.png)
took 108.416 ms to acknowledge and 263.102 ms to observe.
Decoded RGB maximum channel differences on return, reentry and restore
were 2, 1 and 0. Exact PNG equality failed on return and reentry.
The review reports exact RGB equality and uses the fixture comparison's
12-level threshold across the whole frame.

[Push trace](../.local/native-argo/app-yhe47h29/trial-xzan_dum/Composer-frames.json)
and [Back trace](../.local/native-argo/app-yhe47h29/trial-xzan_dum/back-frames.json)
record touch down and up and both controllers' will/did callbacks in
opposite directions. All animated flags were false. There was only one
sampled x position, with 18 and 6 timer ticks respectively. This proves
nonanimated navigation only. A separate --switch trial hit the native lens
but failed to toggle. No parity claim for touch, animation or Liquid Glass.

Status overlay note for rebuilds: the shared StatusBar source now draws
a plain home indicator and island geometry. These are host approximations.
The archived strict run above omitted the home indicator. Neither demonstrates
a SpringBoard implementation. --no-capture is a diagnostic mode without
PNG or tree exports. --drag-switch requests a 240 ms injected gesture.

### Tracing direct switch input

Use --trace --compare-switch to keep the injected switch tap and the
accessibility case separate in the same process. After a touch timeout
the driver requires both the starting semantic value and unchanged saved
preference before exercising accessibility. A failed touch remains a failing
exit status. Diagnostic --disable-animations only affects this app process.
The UIControl and gesture probes forward their original implementations.
Read the [tap trace](../.local/native-argo/app-yhe47h29/trial-surm4n5e/toggle-frames.json)
with `python3 ios-argo/switch-review.py PATH_TO_TRACE`.

The touch reached UISwitch, with _handleLongPress: began and ended at
80.933 and 93.975 ms. Two animations were cancelled, followed by a
successful completion at 696.422 ms. No UIControl sendAction or setOn:animated:
was observed. The 702 sampled triples (on, enabled, tracking) were all
(true, true, false). An injected 34 pt drag, 90 pt drag, tap on the row
and disabled-animation trial also failed. The [separate accessibility case](../.local/native-argo/app-yhe47h29/trial-surm4n5e/times.json)
changed the [saved preference](../.local/native-argo/app-yhe47h29/trial-surm4n5e/toggle-stored.json)
to false and [restored it](../.local/native-argo/app-yhe47h29/trial-surm4n5e/restore-stored.json)
to true. The driver checks only this key in the isolated app's actual
AsyncStorage manifest. A clock rollover changed the full-frame maximum
RGB error to 250. The reviewer now always reports full-frame error and
additionally checks the region outside the clock when the full image
differs beyond threshold. Max error outside the time label was 2 for
Settings and 0 for both Composer comparisons.

### Full client, injected Auto-compact selection

[Settings](../.local/native-argo/app-yhe47h29/trial-knnn1309/settings.png) ·
[Open menu](../.local/native-argo/app-yhe47h29/trial-knnn1309/menu-select.png) ·
[50k selected](../.local/native-argo/app-yhe47h29/trial-knnn1309/select.png) ·
[Back and reopen](../.local/native-argo/app-yhe47h29/trial-knnn1309/choice-reopened.png) ·
[Checked selection](../.local/native-argo/app-yhe47h29/trial-knnn1309/menu-reset-choice.png) ·
[Default restored](../.local/native-argo/app-yhe47h29/trial-knnn1309/reset-choice.png) ·
[Returned](../.local/native-argo/app-yhe47h29/trial-knnn1309/returned.png)

With the same private Run and test home, run from tools/mobile-prototype:

```sh
bash ios-argo/app.sh --metro 4111 --resume app-yhe47h29 --trace --require-appearance --picker
python3 ios-argo/review.py .local/native-argo/app-yhe47h29/trial-knnn1309
python3 ios-argo/app.py --metro 4111 --resume app-yhe47h29 --trace --require-appearance --picker --repeat-picker 5 --no-capture
python3 ios-argo/picker-report.py .local/native-argo/app-yhe47h29/trial-t2swjlma
```

Replace trial directories with those printed to review a new run. On a
fresh isolated Server replace `--resume app-yhe47h29` with
`--pair` and supply the
actual Metro port from run.status. Keep the private home for subsequent
processes. There is no dependency on a leased device for this command.

The unchanged app's Auto-compact row in Composer uses the Expo SwiftUI
picker. Menu.m finds the actual UIButton offering 50k tokens and locates
mounted UICollectionView cells via their labels. The driver checks the hit
target then injects a 60 ms stationary finger via the shared HID path. It
does not invoke the menu action or set the preference. It observes the
button title, absence of the context menu controller and the isolated
Server's server_settings.auto_compact_tokens via a read-only SQLite
connection. The test starts only at default, requires 50000 after the
first choice, and verifies NULL after restoration. An initial diagnostic
attempt needed cleanup via the private owner's agent.setAutoCompact.
The successful screenshot and five performance rounds restored by touch.

Early exports sometimes lost the text while UIKit was carrying it on
a temporary transform layer. Even identical frames could be blank.
LayerAudit.m showed that the glass background retains infinite geometry
animations. Menu.m now waits for the transient CATransformLayer carrying
match-position to retire. The evidence run additionally compared repeated
exports. Reentry and restoration were exact RGB matches. Returned Settings
differed by at most two levels. Both controller directions passed the
lifecycle check. No slide animation was measured. The visible island and
home indicator are approximations. This is no claim of glass parity.

[Raw performance trace](../.local/native-argo/app-yhe47h29/trial-t2swjlma/times.json) ·
[All samples and statistics](../.local/native-argo/app-yhe47h29/trial-t2swjlma/report.json)

17 December 2026, shared M5 Pro, 48 GiB, macOS 27.2.1, simulator frameworks
27.2, 402 × 874 pt at 3x. One process with five consecutive warm rounds,
zero failed rounds or retries in that sample. New process to paired Sessions
was 21.362 s including runtime lookup and Metro. The native host responded
at 11.608 s. Neither includes compilation. Scripted Python driver, no model
in the loop. Same persistent pipes, no screenshots during measurement.
Each round opens, selects, goes Back, reopens, opens the picker and restores.
Tracing, inspection, file writes and waits count in the round. Milliseconds.
Nearest-rank p95 is the maximum at n=5, not a reliable tail estimate.

| Action | Median ack | Median first observation | p95 first observation | Median settled |
| --- | ---: | ---: | ---: | ---: |
| Open menu | 68.297 | 151.153 | 176.920 | 1420.274 |
| Select 50k | 67.625 | 128.351 | 151.925 | 1701.080 |
| Back | 68.917 | 149.050 | 201.545 | — |
| Reopen | 68.969 | 457.215 | 957.442 | — |
| Open to restore | 68.701 | 140.611 | 161.259 | 1410.977 |
| Restore default | 67.803 | 120.340 | 176.730 | 1690.653 |
| Entire round | — | 6812.914 | 7469.462 | — |

Ack starts at input dispatch and includes the contact. First observation
ends on the mounted target or confirmed change. Settled includes the
target lookup, finite animation wait, trace serialization and geometry
check. This is a host readiness check, not panel presentation time.
No equivalent stock baseline exists for this revision and workload.

### Acting on the next inspectable state

Add --semantic-picker to the five-round --no-capture command. This drops
only the waits for menu geometry retirement. It still resolves each menu
cell by label, hit tests its center, requires the selected UIButton title,
a dismissed menu controller, a committed value in the private Server,
Back and reentry, and the restored title and saved default. No animation
was disabled. It cannot assert screenshot readiness. Raw times include
the same tracing and local driver overhead. This is deterministic replay
in one process, without a driving model.

[Semantic run](../.local/native-argo/app-yhe47h29/trial-splaa1yl/times.json) ·
[Summary](../.local/native-argo/app-yhe47h29/trial-splaa1yl/report.json).
Five of five rounds passed, no retries. Both runs exercised the same
six contacts per round. Separate processes at different times on the same
loaded Mac. The 19.436 s launch to paired Sessions is outside the rounds.
No device boot, screenshot, build or model time in the warm samples.

| Action | Median ack ms | Median observed ms | p95 observed ms |
| --- | ---: | ---: | ---: |
| Open | 69.183 | 140.047 | 314.859 |
| Select | 68.756 | 147.800 | 162.867 |
| Back | 69.155 | 180.021 | 317.354 |
| Reopen | 69.927 | 570.384 | 997.090 |
| Open to restore | 70.796 | 149.263 | 181.994 |
| Restore | 68.311 | 144.814 | 158.661 |
| Entire round | — | 1570.589 | 2082.356 |

Nearest-rank p95 is the maximum of five. The total changed because the
driver allowed earlier subsequent input. The individual first observations
were not consistently faster. No stock, device or vendor comparison.

## Earlier fresh private home with explicit relaunch

[Timing record](../.local/native-argo/app-mdotq4oz/trial-8cuekea_/times.json) ·
[Approval state](../.local/native-argo/app-mdotq4oz/trial-8cuekea_/relaunch.json) ·
[Sessions](../.local/native-argo/app-mdotq4oz/trial-8cuekea_/sessions.png) ·
[Before](../.local/native-argo/app-mdotq4oz/trial-8cuekea_/menu-select.png) ·
[Reopened](../.local/native-argo/app-mdotq4oz/trial-8cuekea_/menu-reset-choice.png)

One scripted trial on the same Mac using the already compiled probe.
The first process reached inspectable UI in 16669.954 ms. Owner approval
to persisted pairing took 1646.014 ms. The SwiftUI approval alert still
covered Sessions. With only `--pair`, even waiting for presentation before
approval ended in `TimeoutError: Paired Sessions after alert dismissal`
(trial-ft3tm3wp). The explicit relaunch option records the alert, closes
the process and reopens the same private home. Relaunch to usable Sessions
took 21429.393 ms. These intervals exclude separate entry and input steps.

Drawer, Settings and Composer took 513.953, 1341.423 and 729.655 ms
respectively. Selection acknowledged in 68.004 ms, was observable with the
saved change at 133.145 ms and settled at 1694.641 ms. The six contacts
including capture work took 11578.943 ms. Offline review confirmed reciprocal
lifecycle callbacks, identical selected and reopened RGB, identical initial
and restored Composer RGB, and a maximum Settings channel difference of two.
Both navigation directions reported animated=false. The alert dismissal,
system keyboard and transition animation remain open.

## Same-process pairing and Settings, 18 December 2026

With the isolated pair-local and ios-prototype Runs ready on 4110 and 4111,
from tools/mobile-prototype use a new private home only for a pairing test.
For subsequent navigation reuse its directory with --resume.

```sh
bash ios-argo/app.sh --metro 4111 --pair --trace --require-appearance --picker
python3 ios-argo/review.py .local/native-argo/app-3l7s6qu8/trial-xcbgyn51
```

Replace the review path with the printed trial for a new run. The current
fixture expects an empty Project list. The optional --relaunch-after-pair
exercises a different persistence case.

[First trial](../.local/native-argo/app-r_l4rwnk/trial-fxbhyydf/times.json) ·
[Repeat with stricter readiness](../.local/native-argo/app-3l7s6qu8/trial-xcbgyn51/times.json) ·
[First frame](../.local/native-argo/app-3l7s6qu8/trial-xcbgyn51/sessions-first.png) ·
[Settled Sessions](../.local/native-argo/app-3l7s6qu8/trial-xcbgyn51/sessions.png) ·
[Settings](../.local/native-argo/app-3l7s6qu8/trial-xcbgyn51/settings.png) ·
[Checked after reopening](../.local/native-argo/app-3l7s6qu8/trial-xcbgyn51/menu-reset-choice.png) ·
[Back](../.local/native-argo/app-3l7s6qu8/trial-xcbgyn51/returned.png)

The scene now receives its foreground notification. This alone still left
SwiftUI.PlatformAlertController attached to the root after its presenting
Expo host was deallocated (trial-fc85eswl). Presentation.m associates a
lifetime observer with the nested presenter. On deallocation only, it
requests animated UIKit dismissal of the same remaining active SwiftUI
alert. No Cancel, approval, preference or navigation action is synthesized
by that observer. This is a host compatibility shim. SwiftUI alerts nested
under another modal or in transition at that point remain unsupported.

Both trial-59_9089z and trial-j1wgh007 reached Composer but failed
viewDidAppear. The outer navigation controller entered appearing again
after alert dismissal. Fields.m rechecks its pending appearance after
dismissal completion. Both successful trials logged two UIKit unbalanced
appearance warnings on the same outer controller. Screen callbacks passed
in both directions but the underlying transition accounting is incomplete.
Neither direction animated. No stock OS or independent UIKit parity claim.

The second run additionally requires the empty-state label and two identical
Sessions exports. The first frame still showed loading bars. Frame three
matched frame two and was clean. This capture wait is outside semantic
timing. In that run the paired process never restarted. Process launch
to inspectable entry took 23589.193 ms, Allow to inspectable Sessions
1583.306 ms, Settings 776.414 ms and Composer 419.104 ms. Choosing 50k
took 70.210 ms to acknowledge, 148.583 ms to observe in UI and storage
and 1729.519 ms to settle. Back after restoration took 114.939 ms.
Reopened and restored captures each matched their respective earlier
frames exactly in RGB. Returned Settings differed by two channel levels.
These are single scripted samples under load, without model or boot time.

## Balanced appearance experiment, 18 December 2026

[Warning sequence](../.local/native-argo/app-e7065agr/trial-o4j15u8q/appearance-audit.json) ·
[Raw timing](../.local/native-argo/app-e7065agr/trial-o4j15u8q/times.json) ·
[Reopened menu](../.local/native-argo/app-e7065agr/trial-o4j15u8q/menu-reset-choice.png)

The compiled probe contains a matching begin/end pair at both the root and
outer child attachment sites (checked with otool -tvV). The explicit child
begin did **not** eliminate either UIKit warning. The same outer controller
warned before each recorded state 2, once during startup and once following
alert dismissal. This experiment does not identify the original owner of
the pending transition. Do not infer balanced UIKit state from the successful
screen callbacks. Composer and Back still reported animated=false.

The command handle was lost during interruption. The saved trace reached
final Back. Running the following offline check passed reciprocal screen
callbacks, touches, persistence and restoration. RGB error was zero for
the picker comparisons and at most two levels on Settings return.

```sh
python3 ios-argo/review.py .local/native-argo/app-e7065agr/trial-o4j15u8q
```

Repository verification with VITEST_MAX_WORKERS=1 GOMAXPROCS=2
RAYON_NUM_THREADS=2 pnpm verify exited zero after format, lint and types.
It selected zero dependent tests. Native behavior was checked separately.

## Implicit window appearance, 18 December 2026

[Counts](../.local/native-argo/app-t5liu9uk/trial-n40abm5a/appearance-counts.json) ·
[Timings](../.local/native-argo/app-t5liu9uk/trial-n40abm5a/times.json) ·
[Reopened picker](../.local/native-argo/app-t5liu9uk/trial-n40abm5a/menu-reset-choice.png) ·
[Returned Settings](../.local/native-argo/app-t5liu9uk/trial-n40abm5a/returned.png)

A temporary observer of viewWillAppear and viewDidAppear in the unpaired
development client showed RNSScreenStackView adding the navigation view.
UIKit's viewWillMoveToWindow: invoked __viewWillAppear: implicitly. The
explicit begin/end experiment still warned. Fields.m now checks that the
controller is appearing with no explicit transition or coordinator, then
calls UIKit's matching private __viewDidAppear: with animated=NO. This
depends on iOS 27.2 internals and the host still supplies completion timing.
The observer was removed for the full run.

Fresh pairing through Settings, Composer, selection, reentry, restoration
and Back passed in one process. The two attachments reached state 2 and
the approval alert dismissed once. Zero unbalanced appearance warnings.
The driver records counts before a subsequent launch can replace the
private log. With --require-appearance a warning fails the run. The offline
check below passes, and trial-o4j15u8q now correctly fails the warning check.

```sh
python3 ios-argo/review.py .local/native-argo/app-t5liu9uk/trial-n40abm5a
```

The selected and reopened images matched exactly. The clock changed on
return. Outside its slot the restored Composer matched exactly and Settings
differed by at most two channel levels. Both routes still reported
animated=false with only one sampled horizontal position. This is a
lifecycle correction, with no evidence of slide animation parity.

**Visual exclusion for trial-n40abm5a.** The unchanged development entry
imports .rnstorybook before expo-router/entry. A LogBox banner for
SB_PREVIEW_API_0001 (MissingStoryAfterHmrError, primitives-navigation-pagedtabs--default)
appears from initial entry through returned Settings. It is present in
both the control tree and pixels. These are real app lifecycle and input
observations. Do not use these images as clean appearance references.
The within-run RGB comparisons above include the banner on both sides.

## Isolated capture and navigation requests, 18 December 2026

Use Argo Runs **ios-capture** and **pair-local**. The former uses one
Metro worker and supplies EXPO_PUBLIC_STORYBOOK_WS_PORT from ARGO_PORT_8
to keep the development entry away from the shared default sync port.
Use the actual Metro port from run.status. The example used 4101. This
does not stub the development import, hide the error or select a story.

```sh
bash ios-argo/app.sh --metro 4101 --pair --trace --require-appearance --picker
python3 ios-argo/review.py .local/native-argo/app-lb1lbxaw/trial-9ujsurcm
```

Use the newly printed path to review another trial. Stop both owned Runs
when done. The review rejects preview error labels across every PNG with
a corresponding control tree. It rejects all twelve affected captures
from trial-n40abm5a. The error did not recur in this isolated trial.
The previous failure's cause has not been proven.

[Sessions](../.local/native-argo/app-lb1lbxaw/trial-9ujsurcm/sessions.png) ·
[Settings](../.local/native-argo/app-lb1lbxaw/trial-9ujsurcm/settings.png) ·
[Before](../.local/native-argo/app-lb1lbxaw/trial-9ujsurcm/menu-select.png) ·
[Reopened](../.local/native-argo/app-lb1lbxaw/trial-9ujsurcm/menu-reset-choice.png) ·
[Back](../.local/native-argo/app-lb1lbxaw/trial-9ujsurcm/returned.png) ·
[Times](../.local/native-argo/app-lb1lbxaw/trial-9ujsurcm/times.json) ·
[Appearance](../.local/native-argo/app-lb1lbxaw/trial-9ujsurcm/appearance-counts.json)

One scripted run, existing binary and compiled host. Approval to Sessions
1319.777 ms, Settings 726.742 ms, Composer 307.727 ms, 50k selection
67.500 ms acknowledgement, 116.605 ms observed, 1686.269 ms settled.
Back 112.586 ms. No unbalanced warnings. Both picker image comparisons
matched exactly. Settings maximum RGB channel error was two.

A second process reused that private home with --resume app-lb1lbxaw
--trace --require-appearance --no-capture after adding passive navigation
tracing. The [push](../.local/native-argo/app-lb1lbxaw/trial-1ddjr7qe/Composer-frames.json)
and [pop](../.local/native-argo/app-lb1lbxaw/trial-1ddjr7qe/back-frames.json)
navigation rows contain elapsed ms, event name, selector, requested
animation, UIView animations enabled, appearance state, window attached,
scene activation state and coordinator present. Both requests were animated
with animations enabled, appeared state 2, attached, foreground active,
no current coordinator. RNSScreen callbacks received animated=false.
Slide fidelity remains open. These captures are host evidence only.

## Slide evidence gate

For a paired trace with navigation observations, run from tools/mobile-prototype

```sh
python3 ios-argo/motion.py .local/native-argo/app-lb1lbxaw/trial-1ddjr7qe
(cd ios-argo && python3 -B -m unittest test_motion)
```

The first command is expected to exit 1 on this retained trial. It checks
the foreground screen entering on push and leaving on Back. Both must
receive animated callbacks, with at least three distinct rounded x positions
during their own will/did interval and travel in the expected direction.
It excludes unrelated views and positions before and after the transition.
This tests directional movement only. A passing trace would still need
matched captures and timing against the stock reference.

| Local trial | Push lifecycle ms | Back lifecycle ms | Samples during push / Back |
| --- | ---: | ---: | ---: |
| trial-1ddjr7qe | 3.798 | 4.632 | 0 / 0 |
| trial-s64521dt | 4.453 | 4.257 | 0 / 0 |
| trial-x9uokikq | 17.751 | 3.922 | 0 / 0 |

All six requests specified animation with UIView animations enabled. All
six lifecycle pairs reported false. A zero sample count is missing motion
evidence, not a measurement of zero physical movement. These intervals
exclude driver time. The latter two runs used diagnostic observers.
trial-e7m6cy7_ was interrupted before launch readiness and is excluded.

## Animated paired navigation, 18 December 2026

[Settings](../.local/native-argo/app-lb83sffa/trial-k89_kaf6/settings.png) ·
[Composer](../.local/native-argo/app-lb83sffa/trial-k89_kaf6/composer.png) ·
[Checked choice](../.local/native-argo/app-lb83sffa/trial-k89_kaf6/menu-reset-choice.png) ·
[Back](../.local/native-argo/app-lb83sffa/trial-k89_kaf6/returned.png) ·
[Push samples](../.local/native-argo/app-lb83sffa/trial-k89_kaf6/Composer-frames.json) ·
[Back samples](../.local/native-argo/app-lb83sffa/trial-k89_kaf6/back-frames.json) ·
[Timings](../.local/native-argo/app-lb83sffa/trial-k89_kaf6/times.json)

The [diagnostic trace](../.local/native-argo/app-vjhbr3_t/trial-n2nnr7cy/nav.txt)
showed UIKit resolving 1 and 2 to zero. Navigation.m is a private, version-
specific compatibility shim in the prototype host. It preserves those
requests for an explicit animated push or pop on the visible active RN
navigation controller. It leaves animation, geometry and callbacks to UIKit.
The cause of the original resolution to zero is unknown. The host depends
on Apple libraries and this does not prove stock or independent parity.

Start only the isolated pair-local and ios-capture Runs via Argo, substitute
the actual local Metro port and review the printed trial path. The recorded
trial reused the ready ios-prototype Metro on 4101 and the newly compiled
host via app.py. No changes to app sources or mobile build.

```sh
bash ios-argo/app.sh --metro 4101 --pair --trace --require-appearance --picker
d=.local/native-argo/app-lb83sffa/trial-k89_kaf6
python3 ios-argo/review.py "$d"
python3 ios-argo/motion.py "$d"
```

Single scripted trial, M5 Pro, iOS 27.2 libraries, JS aa7a1e6e4763783da22b2242be27a4acd2e4cca9.
Composer was first observable at 284.925 ms after submission (ack 68.471).
Push will/did span 542.787 ms, foreground dx -401.817 pt. Back was
observable at 574.008 ms (ack 68.638), will/did span 498.262 ms, dx
+401.790 pt. Each had 29 timer samples during its foreground interval,
22 distinct rounded x positions. These are presentation-layer observations,
not rendered refresh rates. Picker selection acknowledged at 67.525 ms and
was visible and stored at 106.673 ms. Zero unbalanced warnings.

The first animated capture trial-nfpxr4br failed the original pixel check
in the navigation-button region. Settings, Composer and returned Settings
now require two successive identical frames, retaining the first for audit.
Final RGB matched exactly for all three comparisons without masking.

## Mid-transition pixel evidence

[Fresh push](../.local/native-argo/app-nr3woi95/trial-am5t_6d7/Composer-motion.png) ·
[Fresh Back](../.local/native-argo/app-nr3woi95/trial-am5t_6d7/back-motion.png) ·
[Repeat push](../.local/native-argo/app-nr3woi95/trial-lu8yj2w5/Composer-motion.png) ·
[Repeat Back](../.local/native-argo/app-nr3woi95/trial-lu8yj2w5/back-motion.png) ·
[Repeat trace](../.local/native-argo/app-nr3woi95/trial-lu8yj2w5/Composer-frames.json)

The opt-in capture archives each visible window's Core Animation presentation
layer and the host status overlay at the first tick with the foreground page
edge between 20% and 80% of screen width. The host writes the archived
bytes after the gesture and renders via the existing Metal compositor.
It does not interpolate screenshots or move model layers. The presentation
archive bypasses the model layer portal naming pass. Portal content, glass,
header continuity and stock visual fidelity have not been established.

With isolated pair-local and local development Metro Runs ready, substitute
the actual Metro port. Recorded trials used ios-prototype on 4101 and
the existing local Argo binary. From tools/mobile-prototype run

```sh
bash ios-argo/app.sh --metro 4101 --pair --motion-capture
python3 ios-argo/app.py --metro 4101 --resume app-nr3woi95 --motion-capture --picker
d=.local/native-argo/app-nr3woi95/trial-lu8yj2w5
python3 ios-argo/review.py "$d"
python3 ios-argo/frame_check.py "$d"
(cd ios-argo && python3 -B -m unittest test_motion test_frame_check)
```

Replace the private home and trial with the printed ones. A new Server
needs a new pairing. Stop owned Runs after testing.

The checker ties the snapshot to its foreground controller and tick, then
looks for the light page edge using the median brightness across the lower
body of the 3x frame. It requires a positive jump of at least three grayscale
levels within two pixels. The settled Settings image failed both coordinates
as a negative control. This check applies to this light-mode flow only.

| Trial and direction | UIKit x px | Pixel edge x | Archive ms |
| --- | ---: | ---: | ---: |
| Fresh push | 945.112 | 945 | 53.775 |
| Fresh Back | 367.194 | 367 | 49.167 |
| Resumed push | 945.710 | 946 | 50.295 |
| Resumed Back | 362.607 | 363 | 44.648 |

These are instrumented visual checks. Synchronous archive creation delays the
main thread, so exclude these runs from agent latency and frame benchmarks.

## Paired dark and light, 18 December 2026

[Dark Settings](../.local/native-argo/app-mjx68sg4/trial-0ml0smez/settings.png) ·
[Dark push](../.local/native-argo/app-mjx68sg4/trial-0ml0smez/Composer-motion.png) ·
[Dark picker](../.local/native-argo/app-mjx68sg4/trial-0ml0smez/menu-reset-choice.png) ·
[Dark Back](../.local/native-argo/app-mjx68sg4/trial-0ml0smez/back-motion.png) ·
[System restored](../.local/native-argo/app-mjx68sg4/trial-0ml0smez/after-system.png) ·
[Light push](../.local/native-argo/app-mjx68sg4/trial-ri_9jojl/Composer-motion.png) ·
[Light picker](../.local/native-argo/app-mjx68sg4/trial-ri_9jojl/menu-reset-choice.png) ·
[Light Back](../.local/native-argo/app-mjx68sg4/trial-ri_9jojl/back-motion.png)

Run from tools/mobile-prototype with the private pair-local and local
development Metro Runs ready. Replace the port, home and trial paths with
those from your run. Stop owned Runs afterwards.

```sh
bash ios-argo/app.sh --metro 4101 --pair --dark --motion-capture --picker
python3 ios-argo/app.py --metro 4101 --resume app-mjx68sg4 --motion-capture --picker
for d in .local/native-argo/app-mjx68sg4/trial-0ml0smez .local/native-argo/app-mjx68sg4/trial-ri_9jojl; do
  python3 -B ios-argo/review.py "$d" && python3 -B ios-argo/frame_check.py "$d"
done
```

The first pass assumes System resolves to Light. The driver taps Argo's
Appearance picker and its Dark item. The app invokes Uniwind and React
Native's RCTAppearance. Storage evidence reads only theme-choice in the
private home. The second pass uses the same pairing after System restoration.
The Appearance label was missing from the exposed accessibility tree.
Targeting uses UIKit hit testing of the UIButton offering Dark instead.
This is an unresolved accessibility difference.

With no connected scene, choosing System saved the preference but kept
dark pixels. Fields.m now includes the local window scene in the process's
connectedScenes when absent. That also exposes Expo developer onboarding,
dismissed by tapping Close. The native scene stayed Light (1), the window
override moved 0 to 2 to 0 and the resolved window style was 1, 2, 1.
No host setting changed. The stable-image gate waits for scroll indicators
to disappear. The restored screenshot matched outside the live clock.

trial-2v3hao6y exposed two issues. The checker incorrectly compared the
first Composer instance with the reopened instance, and the Back archive
did not match the sampled edge. Checks now require each push to reverse
with its own pop and both returns to reach the original Settings instance.
The capture archives the body before the status overlay flushes Core
Animation. The dark checker expects the opposite brightness step to light,
using the measured window style and the same two-pixel tolerance.

| Trial | Push expected / observed px | Back expected / observed px |
| --- | ---: | ---: |
| [Dark](../.local/native-argo/app-mjx68sg4/trial-0ml0smez/times.json) | 938.651 / 939 | 362.544 / 363 |
| [Light](../.local/native-argo/app-mjx68sg4/trial-ri_9jojl/times.json) | 938.416 / 938 | 364.224 / 364 |

Both instrumented host trials passed all four lifecycle and directional
checks apiece, picker persistence, restoration and zero unbalanced warnings.
These checks do not establish stock appearance, glass parity or performance.

## Paired Sessions search through the iOS keyboard

[Focused](../.local/native-argo/app-r1cl3fhs/trial-zp9zwfay/keyboard.png) ·
[Results for ar](../.local/native-argo/app-r1cl3fhs/trial-zp9zwfay/searched.png) ·
[Cleared](../.local/native-argo/app-r1cl3fhs/trial-zp9zwfay/cleared.png) ·
[Dismissed](../.local/native-argo/app-r1cl3fhs/trial-zp9zwfay/blurred.png) ·
[Timed samples](../.local/native-argo/app-r1cl3fhs/trial-8_l7dw1m/report.json)

Use the existing development client, an empty pair-local Run and local
ios-capture or ios-prototype Metro. Substitute the Metro port, home from
the pairing command and printed trials. The measured run used ios-prototype
on 4101. Stop owned Runs after the test.

```sh
bash ios-argo/app.sh --metro 4101 --pair --keyboard
python3 ios-argo/app.py --metro 4101 --resume app-r1cl3fhs --keyboard --no-capture --repeat-keyboard 5
python3 -B ios-argo/keyboard_report.py .local/native-argo/app-r1cl3fhs/trial-8_l7dw1m
python3 -B ios-argo/keyboard_report.py .local/native-argo/app-r1cl3fhs/trial-zp9zwfay
```

The measured rounds start on paired empty Sessions. The field is identified
by UISearchBarTextField and the keys by TUIKBKeyView identifiers a_key,
r_key and delete_key. Each tap injects a 60 ms contact. The driver verifies
the focused field and waits for Argo's own results to echo each query.
Close uses the observed right margin beside the focused field because the
button had no semantic label in this tree. Its touch hit _UIButtonBarButton.
Each round verifies the keyboard is gone, focus released, empty Sessions
restored and the field back in its initial bounds. This is English keyboard
input using UIKit inside the existing host. Pairing itself still uses
UIKeyInput insertion. Dictation, prediction, autocorrection, automatic
capitalization and other layouts are unverified or unsupported.

Early trial-570vobyq exposed an incomplete search: the text field said ar
while the list still showed results for a. Tapping empty space did not
dismiss search. In trial-hk8igr35, nine deletes updated the field on touch
down before the trace captured release. The checker rejects that trial.
The probe now waits for UIKit to deliver the same contact's ended phase.
The application controls and storage are unchanged.

Five of five timed rounds passed in one process, zero retries. Shared M5 Pro,
48 GiB, macOS 27.2.1, iOS 27.2 libraries, JS aa7a1e6e4763783da22b2242be27a4acd2e4cca9.
Times in ms, medians. Ack ends when the host submits release. Field ends
after delivery and observed editor state. Applied includes the result echo
or empty-list check. Each stage excludes key lookup before dispatch. The
round includes lookups, IPC, trace recording and layout restoration.
No screenshot, model time, boot or build in the warm samples.

| Action | Ack | Field | Applied | Applied p95 |
| --- | ---: | ---: | ---: | ---: |
| a | 68.679 | 83.865 | 153.707 | 207.772 |
| r | 69.013 | 83.758 | 153.873 | 230.132 |
| Delete r | 68.373 | 79.639 | 85.989 | 199.287 |
| Delete a | 68.745 | 79.114 | 96.750 | 162.178 |

Focus to keyboard presence median 178.186 ms. Close to blur and keyboard
absence 131.034 ms. Entire round median 1567.091 ms, p95 2112.000 ms.
Nearest-rank p95 is the maximum of five. Process resume to the underlying
Sessions tree took 16397.239 ms before Expo onboarding dismissal. No
matched stock comparison. The separate screenshot run includes compositing
and waiting for repeated pixels, which a blinking cursor can delay.

## Post-crash recheck and denial fixture, 18 December 2026

On aa7a1e6e4763783da22b2242be27a4acd2e4cca9, reuse the ready local
ios-prototype Metro Run (4101 here) and start pair-local through Argo
for the second test. Stop owned Runs afterwards. Use the pinned development
binary checked by app.sh. Its build revision is unknown.

```sh
bash ios-argo/app.sh --metro 4101 --camera-denial --require-appearance
python3 ios-argo/app.py --metro 4101 --pair --trace --require-appearance --picker --motion-capture
d=.local/native-argo/app-9vfuobty/trial-ot2ng4xn # replace with second printed path
python3 ios-argo/review.py "$d"
python3 ios-argo/motion.py "$d"
```

[Paired audit](../.local/native-argo/app-9vfuobty/trial-ot2ng4xn/appearance-counts.json) ·
[Times](../.local/native-argo/app-9vfuobty/trial-ot2ng4xn/times.json) ·
[Composer](../.local/native-argo/app-9vfuobty/trial-ot2ng4xn/composer.png) ·
[Settings return](../.local/native-argo/app-9vfuobty/trial-ot2ng4xn/returned.png)

Both attachments completed, one alert dismissed and zero unbalanced
warnings. The explicit begin/end experiment still fails review. This
rerun uses the private implicit completion described above. One sample
on the development host, Composer ack / observed 68.535 / 377.258 ms,
final Back 69.274 / 624.179 ms. Both lifecycle and motion reviews passed.

[Before](../.local/native-argo/app-c8qllcz3/trial-73z459_9/initial.png) ·
[Pending](../.local/native-argo/app-c8qllcz3/trial-73z459_9/camera-pending.json) ·
[Refused](../.local/native-argo/app-c8qllcz3/trial-73z459_9/denied.png) ·
[Manual entry](../.local/native-argo/app-c8qllcz3/trial-73z459_9/manual.png) ·
[Counters](../.local/native-argo/app-c8qllcz3/trial-73z459_9/camera-final.json) ·
[Times](../.local/native-argo/app-c8qllcz3/trial-73z459_9/times.json)

Camera.m intercepts AVCaptureDevice status and requests for this host
process, denies non-video media and blocks AVCaptureSession startRunning.
Video starts undetermined. The agent can inspect status and issue deny
only while a request is pending. Quitting clears the fixture. No grant,
real privacy prompt, Settings launch, camera use or device parity.
The unchanged Argo and Expo code requested once after the Continue touch,
received one negative completion and read denied once. Zero capture starts.
Manual entry via touch brought up the keyboard, but code boxes overlap
the status bar in the capture. This layout remains unresolved.

### Native keypad and scanner return, 18 December 2026

Run the same camera-denial command above, then use the new trial directory.

```sh
python3 -B ios-argo/camera_report.py .local/native-argo/app-jcy8each/trial-546b4kst
```

[Focused](../.local/native-argo/app-jcy8each/trial-546b4kst/manual.png) ·
[Digit](../.local/native-argo/app-jcy8each/trial-546b4kst/7_key.png) ·
[Deleted](../.local/native-argo/app-jcy8each/trial-546b4kst/Delete_key.png) ·
[Scanner return](../.local/native-argo/app-jcy8each/trial-546b4kst/refused-again.png) ·
[Timings](../.local/native-argo/app-jcy8each/trial-546b4kst/times.json) ·
[Final counters](../.local/native-argo/app-jcy8each/trial-546b4kst/camera-final.json)

One local trial. TUIKBKeyView targets resolved from the native tree, HID
down and up through UIKeyboardLayoutStar. Key 7 ack / observed 69.395 /
122.109 ms and Delete 68.318 / 75.319 ms to release, focused editor value
and React digit state. Return to refusal with the keyboard gone took
540.266 ms (68.459 ms ack). Screenshots are outside the action times.
There was one fixture request, one completion, two denied reads and no
capture starts. No permission persistence beyond this process is implied.

The report passes input and **exits 1 on layout**. UIKit's navigation
bar ends at y=116. RCTUITextField starts at y=16. Scan instead ends at
y=590 with the keyboard at y=572. Stable captures reproduce both overlaps.
A separate read-only Hermes inspection on trial-mx3cl545 observed the
ScreenDrawing stack entry receiving insets 62/34 and header height 116,
and its View receiving padding 0/0. See TypeCodeView → CodeForm →
PinnedFooter → AddressField → PageFieldGroup in packages/client and
packages/kit. PageFieldGroup calls useScreenScroll(true). ScreenBody
sees one child so leaves the claim enabled. useScreenInsets passes
automatic to screenInsets, which removes both edges. A stock comparison
is still needed. The host does not override the app's chosen padding.

### Archived Apple comparison for the same focused states

The driver now enters 2 to match the stock capture. No new device action.
[Apple empty](../.local/ios-code.png) ·
[Host empty](../.local/native-argo/app-y1t7sy66/trial-8cofrgqy/manual.png) ·
[Apple 2](../.local/ios-digit.png) ·
[Host 2](../.local/native-argo/app-y1t7sy66/trial-8cofrgqy/2_key.png) ·
[Raw comparison](../.local/native-argo/app-y1t7sy66/trial-8cofrgqy/stock-pixels.json) ·
[Host times](../.local/native-argo/app-y1t7sy66/trial-8cofrgqy/times.json)

```sh
python3 -B ios-argo/code_pixels.py .local/native-argo/app-y1t7sy66/trial-8cofrgqy
```

The earlier stock record identifies 1dd85ba48ed250626aad988ad9d94e4f1f8be156.
Host checkout 5ca41f0f4a1faefda7c413e2b9a98432021d76b1, app sources
unchanged from aa7a1e6e4. No diff since the stock revision in the
Add a Server, FieldGroup, Screen or PinnedFooter directories. Binary
provenance remains incomplete. The host took the denial path first.
This compares focused states only, without a matched timing or consent claim.

Both stock captures show the same app overlap. Do not offset the host UI
to mask it. Decoded 1206 × 2622 RGB, half-open pixel bands, max channel
difference on empty / 2. All pixels included.

| Rows | Region | Empty | 2 |
| --- | --- | ---: | ---: |
| 0–186 | Status and code cells | 255 | 255 |
| 186–348 | Header | 1 | 1 |
| 348–1716 | Form | 1 | 1 |
| 1716–2622 | Keyboard | 2 | 3 |

The top band includes the changing clock and a black island on the host
that is absent in the reference. 35,173 / 35,133 pixels in this band
exceed 12 levels. An additional crop of the first digit at x=[132,186),
y=[123,171) has max error 0 / 1. The visual difference in system chrome
remains open. The form layout checker intentionally continues to fail.

### Framebuffer correction

[Host after](../.local/native-argo/app-fvk3emgc/trial-s6vj9fkw/2_key.png) ·
[Full counts](../.local/native-argo/app-fvk3emgc/trial-s6vj9fkw/stock-pixels.json) ·
[Touch times](../.local/native-argo/app-fvk3emgc/trial-s6vj9fkw/times.json) ·
[Top strips, stock above host](../.local/native-argo/status-inspect.png)

The Argo probe now omits the shared host's extra black camera UIView
when compiling its private Bars.m. This models the archived framebuffer
capture. There is no pixel retouching, and the safe area remains intact.
After the rerun 6,474 / 6,204 pixels exceed 12 levels in the top band.
Outside the clock slot 3,254 still differ above threshold in each state.
Stock has a solid battery and circular cellular dots. The host has an
outlined battery and rounded squares, with a different Wi-Fi glyph.
The other bands retain the maxima above. The fresh trial again passed
the denial and input checks and failed the overlapping form check.
