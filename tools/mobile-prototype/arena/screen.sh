#!/bin/bash
set -eu
cd "$(dirname "$0")"
mkdir -p .local
out="$PWD/.local"
cd "${ARENA_ROOT:-/Users/milad/Developer/arena-mobile}"
rn=node_modules/react-native/ReactCommon
screens=node_modules/react-native-screens/common/cpp/react/renderer/components/rnscreens
opts=(-std=c++20 -O2 -fobjc-arc -DFOLLY_NO_CONFIG -DFOLLY_MOBILE=1 -DFOLLY_USE_LIBCPP=1 -DFOLLY_CFG_NO_COROUTINES=1 -I"$rn" -I"$rn/jsi" -I"$rn/yoga" -I"$rn/react/renderer/graphics/platform/ios" -I"$rn/react/renderer/components/view/platform/cxx" -Iios/Pods/Headers/Public/ReactNativeDependencies -Iios/build/generated/ios/ReactCodegen -I"$screens")
for name in RNSScreenState RNSScreenShadowNode; do
 xcrun --sdk macosx clang++ "${opts[@]}" -c "$screens/$name.cpp" -o "$out/$name.o"
done
if [[ ${1:-} == --field-sdk || ${1:-} == --stack-sdk ]]; then
  # Build a private flattened React header map like the Pods public headers.
  headers="$out/screen-headers"
  python3 - "$headers" <<'MAP'
from pathlib import Path
import sys
dest = Path(sys.argv[1]) / 'React'
dest.mkdir(exist_ok=True, parents=True)
for folder in Path("node_modules/react-native/ReactApple/Libraries").glob("*/*/Exported"):
    link = dest.parent / folder.parent.name
    if not link.exists():
        link.symlink_to(folder.resolve())
for path in sorted(Path('node_modules/react-native/React').rglob('*.h')):
    link = dest / path.name
    if not link.exists():
        link.symlink_to(path.resolve())
MAP
  opts+=(-I"$headers" -I"$out/../../input" -I"$rn/callinvoker" -I"$rn/runtimeexecutor")
fi
if [[ ${1:-} == --stack-sdk ]]; then
  opts+=(-include "$out/../stack/Controllers.h")
fi
xcrun --sdk macosx clang++ "${opts[@]}" -fsyntax-only node_modules/react-native-screens/ios/RNSScreen.mm
