#!/bin/bash
set -eu
here=$(cd "$(dirname "$0")" && pwd)
out=$1
rn=$(cd "$2" && pwd)
src=$rn/React/CoreModules
sdk="$out/lifecycle"
mkdir -p "$sdk/React" "$sdk/FBReactNativeSpec"
for file in React/{RCTEventEmitter,RCTAssert,RCTBridge,RCTEventDispatcherProtocol,RCTInitializing,RCTUtils} FBReactNativeSpec/FBReactNativeSpec CoreModulesPlugins; do
  echo '#pragma once' >"$sdk/$file.h"
done
flags=(-std=c++20 -fobjc-arc -O2 -I"$sdk" -I"$src" -include "$here/Spec.h")
clang++ "${flags[@]}" -x objective-c++ -c - -o "$out/RCTAppState.o" <"$src/RCTAppState.mm"
clang++ "${flags[@]}" -x objective-c++ -c - -o "$out/RCTKeyboardObserver.o" <"$src/RCTKeyboardObserver.mm"
mkdir -p "$sdk/UIKit"
for file in React/{RCTConstants,RCTConvert,RCTBridgeModule} UIKit/UIKit; do echo '#pragma once' >"$sdk/$file.h"; done
flags+=(-DPROBE_STYLE -include "$here/Appearance.h")
clang++ "${flags[@]}" -x objective-c++ -c - -o "$out/RCTAppearance.o" <"$src/RCTAppearance.mm"
(cd "$rn"; shasum -a 256 React/CoreModules/RCTAppearance.{mm,h} Libraries/Utilities/{Appearance,useColorScheme}.js) >"$sdk/appearance.sha256"
clang++ "${flags[@]}" -c "$here/State.mm" -o "$out/SceneState.o"
node "$here/compile.mjs" "$rn" "$sdk" "${3:-}"
(cd "$rn"; shasum -a 256 React/CoreModules/{RCTAppState,RCTKeyboardObserver}.{mm,h} Libraries/{Components/Keyboard/Keyboard,Utilities/dismissKeyboard,Components/TextInput/TextInputState,Components/AccessibilityInfo/AccessibilityInfo,AppState/AppState,EventEmitter/{NativeEventEmitter,RCTDeviceEventEmitter},vendor/emitter/EventEmitter}.js) >"$sdk/sha256"
(cd "$rn"; shasum -a 256 Libraries/Utilities/{BackHandler.android,HardwareBackPressEvent}.js src/private/webapis/{dom/events/{Event,internals/EventInternals},webidl/PlatformObjects}.js) >"$sdk/back.sha256"
