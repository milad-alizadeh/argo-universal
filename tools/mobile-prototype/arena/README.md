# Arena Mobile on the native host

Arena Mobile `9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3`, React 19.2.3, RN 0.86.0, react-native-screens 4.25.2. The existing Arena worktree is read-only. No Metro, browser, login, transaction, cloud build or remote data. Run from tools/mobile-prototype with the prebuilt shared host, or build that first with `bash run.sh --build`. ARENA_ROOT defaults to /Users/milad/Developer/arena-mobile and requires installed packages, local Pod headers and generated ReactCodegen headers.

- `ARENA_MEDIA=1 bash arena/run.sh` starts the persistent agent. Send one JSON object per line. Omit ARENA_MEDIA for the earlier layout-only trials. Window screenshots overwrite arena/.local/agent.png.
- `ARENA_MEDIA=1 python3 arena/check.py` checks the real entry and URL interception without opening a window. See [entry log](.local/startup.log).
- `ARENA_NORMAL=1 bash arena/run.sh < arena/search.jsonl` runs guest Search with on-demand captures. `bash arena/screen.sh` compiles the two C++ object files then reproduces the separate Objective-C++ build failure.

```jsonl
{"op":"launch","until":{"id":"button.download-from-app-store","enabled":true}}
{"op":"inspect"}
{"op":"screenshot"}
{"op":"tap","target":"button.download-from-app-store"}
{"op":"logs"}
```

## Native navigation

[Guest Menu → Profile → Language & Region → Back twice](../benchmarks/MENU.md) exercises app callbacks without a route command.

[Language & Region push and Back](standard/README.md) covers the installed standard native stack, callbacks, retention and control gaps. The earlier guest Search and flag probes below cover separate paths.

## Guest Search

Run `python3 arena/search-test.py` to assert the source trace, native measurement, focused input, text, clear event and return to Home without screenshots. [Protocol](search.jsonl) · [Regression trace](.local/search-test.jsonl). The title field is a host label derived from app test IDs. The field contents, buttons, focus and callback effects are observed independently.

The ordinary entry executes index.js, the app's guest and auth contexts, useAuthNavigation, React Navigation, TabNavigation, Home, SearchHistory and SearchBox. The guest fixture has no user session. The host never sets the current route. Home opens the modal after its own delay. The host places a native NSTextField at the Yoga bounds and reports first responder focus. Input replaces the field string and calls onChangeText. Rust hit tests the clear and dismissal controls and dispatches the corresponding app onPress. Search and clear SVGs come from the app's TSX via a restricted SvgXml adapter and NSImage. Modal composition preserves the underlying Home tree while restricting actions to the modal.

The test stops before submission. It does not exercise results, commerce, login or account persistence. [Guest adapters](guest.mjs), [tab adapters](tabs.mjs) and [Home adapters](home.mjs) inventory the missing services and components. In particular the store includes only the search history reducer, storage is in memory, the search client is Arena's no-op implementation, experiments are local, and the Home data rails remain unloaded. FlatList supports the empty data header only. The Home header and wallet translation are now present. Tab icons and keyboard avoidance remain omitted. Other tabs are outside the tested path. No soft keyboard, IME, UIKit or Android behavior is inferred from the Mac field.

## Earlier upgrade flag case

[Entry loader](start.mjs) executes index.js and AppRegistry registration, App, bootstrap, RootComponent, Arena's FlagOverridesService and the upgrade gate. The local Settings fixture supplies mobile-forced-upgrade-screen. The app selects ForcedUpgradeScreen, AppUpdateScreen and AppUpdateButton, reads the local English translations and default light theme, then calls appStoreLink. Linking records the exact requested store URL locally and never opens it. A host commit acknowledges the call. There is no app navigation or semantic change.

The installed JS ReactFabric renderer writes into the prototype's persistent JS tree. In the Arena build Rust passes the hierarchy to [layout.mm](layout.mm). It uses the actual RNSScreenState constructor for screen extent and origin, Arena's compiled Yoga sources for bounds, AppKit text measurement and hit testing against the single laid-out button. NSImage reads the bundled PNG and SVG files. [Local video](media.m) uses AVAssetReader, Core Image and a display link. Only the local video track is decoded. The synchronous AVAsset track lookup emits a macOS deprecation warning. No audio or live hardware. Capture cadence and display latency were not measured.

[Media capture 1](../.local/matched/arena-media-1.png) · [Media capture 2](../.local/matched/arena-media-2.png) · [Raw service timings](../.local/matched/arena-media.jsonl) · [Separate layout-only trials](../benchmarks/README.md). One media run took 551.440 ms through first agent response and 57.692 ms through tap acknowledgment. Yoga measured x 33, y 671, width 327 and height 56. FFmpeg RGB24 decoding found 379309 changed channel values across the two frames. Both frames had the same 7962 pixels above red 200 in rows 516 through 771, including the static logo.

## Blockers and substitutions

Normal startup reaches Arena's RootNavigation through its native React Navigation packages. [Native resolution](navigation.mjs) checks that NativeStackView.native.js was included. Missing optional RNCMaskedView and RNSModule return null. RN's [Flow codegen fallback](codegen.mjs) runs through the installed Hermes parser and Babel. The earlier RNSScreen import failure is resolved for this slice. [Schema discovery](specs.mjs) uses the installed React Native TypeScript parser. [Fabric](../fabric.mjs) registers six screen host types and [native measurements](measure.mjs) return Yoga bounds to JS. Screen commands throw when invoked. RNSScreenState.cpp and RNSScreenShadowNode.cpp compile for macOS. The latter is not linked into a full C++ Fabric runtime. ios/RNSScreen.mm:1 fails with `'UIKit/UIKit.h' file not found`. Native navigation controllers, gestures, transitions and screen lifecycle need implementation. The separate marketplace results route and auctions are unsupported.

[Adapter inventory](platform.mjs) lists all injected bindings. Host-only providers, local flag cache, no-op analytics, auth, messaging, network configuration, app lifecycle, splash, update checks, suppressed startup services and omitted unmounted branches limit the claim. Real auth, data fetching, tracking, flags service, deep links, KYC, navigation beyond guest Home/Search and permission delivery are untested. No WebViewSessionPrimer runs. The renderer handles a narrow layout/style subset, substitutes system font metrics, omits BlurView, ignores animation transitions, and renders TouchableOpacity via a Rust hit region. The tint layer also appears as a stripe in the diagnostic tree. No UIKit, Android or visual parity claim.

### Navigation compile probe with field headers

From tools/mobile-prototype run `bash arena/screen.sh --field-sdk`. This builds the C++ objects and then runs Clang syntax checking on the unchanged ios/RNSScreen.mm. The private React and RCTFoundation header maps resolve the RCTComponent.h and RCTDeprecation.h imports. The local UIKit input header resolves UIKit/UIKit.h. React/RCTUtils.h:93 then fails on UIApplication, followed by UIWindow, UIViewController, UIStatusBarManager and UIImage. The default probe without the input header still stops at UIKit/UIKit.h. Neither probe links or invokes the native screen controller. The next implementation needs real window, responder chain, controller containment, appearance events and presentation behavior. Aliasing these types to desktop classes would conceal the missing behavior.
