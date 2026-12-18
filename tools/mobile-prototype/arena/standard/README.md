# Standard native stack on the Mac host

Run `python3 arena/stack/check.py` from tools/mobile-prototype. This uses the [Arena setup](../README.md), starts the real guest entry once, and requires three push and Back cycles with distinct detail controllers and the same Home tag. [Requests](../push.jsonl) also work directly with `ARENA_NORMAL=1 bash arena/run.sh <arena/push.jsonl`. For an explicit rebuild use `bash arena/build.sh`. No platform simulator or device is used by these commands.

## Source boundary

Arena Mobile 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3 uses React Native 0.86 and react-native-screens 4.25.2. [Compile script](compile.sh) feeds unchanged installed Objective-C++ to Clang on arm64 macOS. The private [include map](includes.py) supplies framework declarations and preserves the upstream Screen, Stack, enum, event and interaction headers. [Hashes](../.local/full-sdk/sha256) identify the inputs. This compiles a subset of the dependency against a private ABI. It does not load an iOS binary or use the full Expo or Fabric native runtime.

| Executed source | Observed responsibility |
| --- | --- |
| Arena entry, HomeTabNavigationStack, NavigationRef, LanguageRegionScreen, DefaultHeader | [Push hook](../route.mjs) invokes Arena's navigation function. Real Back control dispatches goBack. Local guest and language data, disabled locale changes. |
| RNSScreenStack.mm | Creates RNSNavigationController, attaches through didMoveToWindow, owns the React children, filters controllers, issues animated push and pop, requests outgoing snapshot, receives willShow and didShow. |
| RNSScreen.mm | Creates RNSScreen, applies the supported props, computes bounds and transition direction, emits appearance, dismissal and progress endpoints. |
| RNSViewInteractionManager.mm, RNSHeaderHeightChangeEvent.mm, RNSScreenViewEvent.mm | Compiled dependencies. Linkage alone does not establish touch or header fidelity. |
| [Compatibility runtime](../stack/runtime.mm) and [bindings](Bindings.mm) | Single application, key window, root, containment and navigation state machine. One added or removed child. React ownership and physical parent are independent. The outgoing snapshot holds geometry while paint.m retains the previous pixels as a draw list. |
| [JS bridge](../stack/bridge.mjs), Rust host and [Fabric types](../stack/Fabric.h) | Find one Home stack by test ID, pass tag order and a subset of the entering screen props. Deliver a Delete observation before removal and reconcile via synchronous updateContainer. Forward four appearance callbacks to mounted JS handlers. Dismiss retires the mapping at Settled. The host forwards transition progress to the app’s Animated.event mapping using compatibility scalar values. Bounds and stack finish are diagnostic sinks. |

The first linked push succeeded but Back failed an upstream ownership check in unmountChildComponentView. Removing the snapshot's physical source had cleared the React owner prematurely. The regression asserts exact callback order across repeated unmounts. A pop emits Dismiss before Disappear. The outgoing snapshot has no progress events. Returning Home reports forward false.

## Limits

The [surface](../paint.m) draws Yoga output using AppKit with a host-defined 320 ms slide. stackFrame samples are draw calls, including React redraws. They cannot establish display cadence or iOS animation curves. The semantic tree is an agent projection, without OS accessibility validation. The app uses its own header on this route. No UIKit bar, system status region, safe-area model beyond zero insets, interactive swipe, gesture recognition, modal, cancellation, orientation change, device permission, Liquid Glass, or Android comparison is proven. Gesture objects only support registration. Several declarations are for compilation and type tests alone. Unimplemented selectors can raise exceptions. The platform-version gate for iOS 26 code is off. The [transition coordinator](Transition.mm) handles the observed noninteractive slide. Both controller animation blocks register real CADisplayLinks and sample Core Animation presentation layers. [Readbacks and raw timings](../../benchmarks/INPUT.md) include the mounted JS progress handler. General transition coordination, native Animated execution, complete prop reconciliation and multi-stack rendering remain open.

The [retention log](../.local/retention.jsonl) includes native and JS events. The [control requirements](../../benchmarks/ACCEPTANCE.md) remain independent. Keep the existing Apple session and all device storage intact. Do not provision the missing Android artifact.
