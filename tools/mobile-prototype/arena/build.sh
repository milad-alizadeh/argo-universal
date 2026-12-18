#!/bin/bash
set -eu
cd "$(dirname "$0")"
out="$PWD/.local"
mkdir -p "$out"
root=${ARENA_ROOT:-/Users/milad/Developer/arena-mobile}
rn="$root/node_modules/react-native/ReactCommon"
export YOGA="$rn/yoga"
find "$YOGA/yoga" -name '*.cpp' -print0 | xargs -0 -P 3 -n 1 bash -c '
  obj=".local/$(basename "$1").o"
  if [[ ! -e "$obj" || "$1" -nt "$obj" ]]; then
    clang++ -std=c++20 -O2 -I"$YOGA" -c "$1" -o "$obj"
  fi' compile
clang -fobjc-arc -O2 -c media.m -o "$out/media.o"
clang -fobjc-arc -O2 -c paint.m -o "$out/paint.o"
clang++ -std=c++20 -fobjc-arc -O2 -I"$YOGA" -I"$rn" -I"$rn/jsi" -I"$rn/react/renderer/graphics/platform/ios" -I"$root/ios/Pods/Headers/Public/ReactNativeDependencies" -DFOLLY_NO_CONFIG -DFOLLY_MOBILE=1 -DFOLLY_USE_LIBCPP=1 -DFOLLY_CFG_NO_COROUTINES=1 -I"$root/node_modules/react-native-screens/common/cpp/react/renderer/components/rnscreens" -c layout.mm -o "$out/layout.o"
bash ../lifecycle/build.sh "$out" "$root/node_modules/react-native" arena
(cd "$root/node_modules/react-native"; shasum -a 256 Libraries/Utilities/Platform.android.js Libraries/Core/ReactNativeVersion.js Libraries/Components/Touchable/TouchableOpacity.js Libraries/Animated/Easing.js Libraries/Animated/animations/{Animation,TimingAnimation}.js Libraries/StyleSheet/flattenStyle.js Libraries/Pressability/{Pressability,usePressability,PressabilityPerformanceEventEmitter}.js Libraries/StyleSheet/Rect.js Libraries/Components/Keyboard/KeyboardAvoidingView.js src/private/styles/composeStyles.js) >>"$out/lifecycle/sha256"
bash ../input/build.sh "$out" "$root/node_modules/react-native"
bash stack/build.sh "$out" "$root"
bash standard/compile.sh
bash events/build.sh
ar rcs "$out/libLayout.a" "$out"/full-sdk/*.o "$out"/*.cpp.o "$out"/*.stack.o "$out/layout.o" "$out/paint.o" "$out/media.o" "$out/RCTAppState.o" "$out/RCTKeyboardObserver.o" "$out/RCTAppearance.o" "$out/SceneState.o" "$out/field.o" "$out/adapter.o" "$out/singleline.o"
"${RUSTC:-../.local/rustc}" --edition 2021 --cfg arena -O ../main.rs -L "$out" -l static=Layout -l dylib=ViewEvents -C link-arg=-Wl,-rpath,@executable_path -l c++ -L ../.local -l dylib=ProbeGlass -C link-arg=-Wl,-rpath,@executable_path/../../.local -l framework=AVFoundation -l framework=CoreImage -l framework=QuartzCore -l framework=CoreMedia -l framework=CoreVideo -l framework=AppKit -o "$out/arena-host"
