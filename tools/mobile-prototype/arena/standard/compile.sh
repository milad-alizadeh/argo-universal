#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
src="${ARENA_ROOT:-/Users/milad/Developer/arena-mobile}/node_modules/react-native-screens/ios"
out=$PWD/.local/full-sdk
mkdir -p "$out"
python3 standard/includes.py "$src" "$out"
rn="$src/../../react-native/ReactCommon"
app="$src/../../.."
flags=(-I"$src/../common/cpp/react/renderer/components/rnscreens" -DFOLLY_NO_CONFIG -DFOLLY_MOBILE=1 -DFOLLY_USE_LIBCPP=1 -DFOLLY_CFG_NO_COROUTINES=1 -I"$rn" -I"$rn/jsi" -I"$rn/yoga" -I"$rn/react/renderer/graphics/platform/ios" -I"$app/ios/Pods/Headers/Public/ReactNativeDependencies" -fobjc-arc -O2 -std=c++20 -I"$out/cpp" -I"$out" -Istandard -Istack/cpp -Istack -I../input -include standard/Screen.h -ferror-limit=0)
units=(RNSScreenStack RNSScreen events/RNSHeaderHeightChangeEvent events/RNSScreenViewEvent helpers/RNSViewInteractionManager)
for unit in "${units[@]}"; do
  # Read unedited source on stdin so imports resolve against the private SDK.
  clang++ "${flags[@]}" -x objective-c++ -c - -o "$out/${unit##*/}.o" < "$src/$unit.mm"
done
(cd "$src"; shasum -a 256 "${units[@]/%/.mm}" "${units[@]/%/.h}" RNSEnums.h helpers/RNSViewInteractionAware.h) >"$out/sha256"
# Unavailable selectors are deliberately declared for linkage only.
# Keep upstream diagnostics enabled and limit these exceptions to the compatibility file.
clang++ "${flags[@]}" -Wno-incomplete-implementation -Wno-objc-property-implementation -c standard/Bindings.mm -o "$out/Bindings.o"
clang++ "${flags[@]}" -c standard/Transition.mm -o "$out/Transition.o"
