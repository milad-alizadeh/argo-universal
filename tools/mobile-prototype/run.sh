#!/bin/bash
# Throwaway local host, separate from the Expo Run.
set -eu
cd "$(dirname "$0")"
out="$PWD/.local"
mkdir -p "$out"
for file in swift/* ../../packages/kit/node_modules/@expo/ui/ios/TextFieldView.swift ../../apps/universal-app/node_modules/expo-camera/ios/Common/BarcodeUtils.swift ../../packages/kit/node_modules/@expo/ui/ios/Button/Button{,Props}.swift ../../packages/kit/node_modules/@expo/ui/ios/Picker/PickerView.swift ../../packages/kit/node_modules/@expo/ui/ios/Toggle/ToggleView.swift ../../packages/kit/node_modules/expo-glass-effect/ios/Glass{Style,View}.swift; do
  if [[ ${1:-} == --build || "$file" -nt "$out/libProbeGlass.dylib" ]]; then bash swift/build.sh; break; fi
done
if [[ ${1:-} == --paired && ( ! -e "$out/network.cjs" || network-build.mjs -nt "$out/network.cjs" ) ]]; then node network-build.mjs; fi
if [[ ! -s "$out/navigation/Back.inc" || ../../apps/universal-app/node_modules/react-native-screens/ios/RNSScreenStackHeaderConfig.mm -nt "$out/navigation/Back.inc" || ! -e "$out/navigation/runtime.o" || -n $(find arena/standard arena/stack navigation/build.sh -type f ! -name "*.md" ! -name "*.mjs" ! -name "*.py" -newer "$out/navigation/runtime.o" -print -quit) ]]; then
  bash navigation/build.sh
fi
if [[ "$out/navigation/runtime.o" -nt "$out/host" || ! -x "$out/host" || ! -e "$out/lifecycle/sha256" || -n $(find lifecycle -type f ! -name "*.md" -newer "$out/host" -print -quit) || "$out/libProbeGlass.dylib" -nt "$out/host" || ${1:-} == --build || ! -x "$out/host" || compose.rs -nt "$out/host" || navigation/Compositor.inc -nt "$out/host" || navigation/Header.inc -nt "$out/host" || navigation/Surface.m -nt "$out/host" || main.rs -nt "$out/host" || surface.m -nt "$out/host" || input/field.m -nt "$out/host" || input/UIKit/UIKit.h -nt "$out/host" ]]; then
  compiler=${RUSTC:-$(command -v rustc || echo "$out/rustc")}
  if [[ ! -x "$compiler" ]]; then echo 'Set RUSTC to a local rustc executable.' >&2; exit 1; fi
  bash lifecycle/build.sh "$out" ../../apps/universal-app/node_modules/react-native
  bash input/build.sh "$out" ../../apps/universal-app/node_modules/react-native
  bash lifecycle/link.sh "$out" ../../apps/universal-app/node_modules/react-native
  bash lifecycle/motion.sh "$out" ../../apps/universal-app/node_modules/react-native
  clang -fobjc-arc -O2 -c navigation/Surface.m -o "$out/surface.o"
  extra=()
  for obj in "$out"/navigation/*.o; do extra+=(-C link-arg="$obj"); done
  "$compiler" "${extra[@]}" --edition 2021 -O main.rs -C link-arg="$out/surface.o" -C link-arg="$out/field.o" -C link-arg="$out/RCTAppState.o" -C link-arg="$out/RCTAppearance.o" -C link-arg="$out/RCTKeyboardObserver.o" -C link-arg="$out/SceneState.o" -C link-arg="$out/Motion.o" -C link-arg="$out/Link.o" -C link-arg="$out/adapter.o" -C link-arg="$out/singleline.o" -l c++ -L "$out" -l dylib=ProbeGlass -C link-arg=-Wl,-rpath,@executable_path -l framework=ScreenCaptureKit -l framework=QuartzCore -l framework=AppKit -o "$out/host"
fi
if [[ ${1:-} == --build ]]; then exit 0; fi
if [[ ${1:-} == --prepare ]]; then exit 0; fi
unset COMPOSER GLASS_SCENE ANDROID_SCENE PAIR_RUN
if [[ ${1:-} == --paired ]];then export PAIR_RUN=1; shift; fi
if [[ ${1:-} == --compose ]]; then bash compose.sh --build; export COMPOSER=1 ANDROID_SCENE=1; shift; fi
if [[ ${1:-} == --glass || ${1:-} == --composer ]]; then echo 'Mac-drawn path: this is not how iOS looks. For iOS use ios-layout.' >&2; fi
if [[ ${1:-} == --glass ]]; then export GLASS_SCENE=1; shift; fi
if [[ ${1:-} == --composer ]]; then export COMPOSER=1; shift; fi
if [[ ${1:-} == --agent ]]; then exec python3 agent.py; fi
if [[ ${1:-} == --proof ]]; then exec "$out/host" "$out"; fi
exec "$out/host"
