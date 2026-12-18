#!/bin/bash
set -eu
cd "$(dirname "$0")/../arena"
app=$(cd ../../../apps/universal-app && pwd)
src="$app/node_modules/react-native-screens/ios"
out="$PWD/../.local/navigation"
mkdir -p "$out"
python3 standard/includes.py "$src" "$out"
rn="$app/node_modules/react-native/ReactCommon"
deps="${ARENA_ROOT:-/Users/milad/Developer/arena-mobile}/ios/Pods/Headers/Public/ReactNativeDependencies"
flags=(-DREACT_NATIVE_VERSION_MINOR=88 -I"$src/../common/cpp/react/renderer/components/rnscreens" -DFOLLY_NO_CONFIG -DFOLLY_MOBILE=1 -DFOLLY_USE_LIBCPP=1 -DFOLLY_CFG_NO_COROUTINES=1 -I"$rn" -I"$rn/jsi" -I"$rn/yoga" -I"$rn/react/renderer/graphics/platform/ios" -I"$deps" -fobjc-arc -O2 -std=c++20 -I"$out/cpp" -I"$out" -Istandard -Istack/cpp -Istack -I../input -include standard/Screen.h -ferror-limit=0)
units=(RNSScreenStack RNSScreen events/RNSHeaderHeightChangeEvent events/RNSScreenViewEvent)
if [[ ! -f "$out/sha256" || -n $(find standard stack -name '*.h' -newer "$out/sha256" -print -quit) ]] || ! (cd "$src"; shasum -a 256 -c "$out/sha256" >/dev/null); then
for unit in "${units[@]}"; do
  clang++ "${flags[@]}" -x objective-c++ -c - -o "$out/${unit##*/}.o" < "$src/$unit.mm"
done
(cd "$src"; shasum -a 256 "${units[@]/%/.mm}" "${units[@]/%/.h}" RNSEnums.h) >"$out/sha256"
fi
clang++ "${flags[@]}" -Wno-incomplete-implementation -Wno-objc-property-implementation -c standard/Bindings.mm -o "$out/Bindings.o"
clang++ "${flags[@]}" -c standard/Transition.mm -o "$out/Transition.o"
clang++ -DSTANDARD_ONLY -fobjc-arc -O2 -std=c++20 -Istack/cpp -Istack -I../input -c stack/runtime.mm -o "$out/runtime.o"
# Compile the installed back visibility method verbatim in the host header adapter.
header="$src/RNSScreenStackHeaderConfig.mm"
sed -n '/^- (BOOL)shouldBackButtonBeVisibleInNavigationBar:/,/^}/p' "$header" > "$out/Back.inc"
test "$(grep -c '^- (BOOL)' "$out/Back.inc")" = 1
shasum -a 256 "$header" "$out/Back.inc" > "$out/back.sha256"
