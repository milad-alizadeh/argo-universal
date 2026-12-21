#!/bin/bash
# Build React Native's own Yoga and its JNI binding for this Mac's JVM. Writes .local/android-react/libyoga.dylib.
set -euo pipefail
cd "$(dirname "$0")/../.."
rn=$(cd ../../apps/universal-app && node -p "path.dirname(require.resolve('react-native/package.json'))")
yoga="$rn/ReactCommon/yoga"
jni="$rn/ReactAndroid/src/main/jni/first-party/yogajni/jni"
# Android Studio's JVM ships no headers; the NDK's jni.h is the one self-contained JNI header on this Mac.
header=$(ls "$HOME"/Library/Android/sdk/ndk/*/toolchains/llvm/prebuilt/darwin-x86_64/sysroot/usr/include/jni.h | tail -1)
out=.local/android-react
mkdir -p "$out/yoga" "$out/include"
cp "$header" "$out/include/jni.h"
version=$(node -p "require('$rn/package.json').version")-basis
if [[ -f $out/libyoga.dylib && $(cat "$out/yoga/version" 2>/dev/null) == "$version" ]]; then exit 0; fi
export yoga jni out
# React Native's current renderer marks a changed node dirty and keeps its computed flex basis
# (YogaLayoutableShadowNode.cpp). The older shadow nodes used here clear it, which lays a view out
# differently when only its border changes. Drop that one line, so both agree.
grep -q '^    setLayoutComputedFlexBasis(FloatOptional());$' "$yoga/yoga/node/Node.cpp"
grep -v '^    setLayoutComputedFlexBasis(FloatOptional());$' "$yoga/yoga/node/Node.cpp" > "$out/yoga/Node.cpp"
rm -f "$out"/yoga/*.o
find "$yoga/yoga" "$jni" -maxdepth 3 -name '*.cpp' -not -path '*/tests/*' -not -path '*/yoga/node/Node.cpp' -print0 | xargs -0 -P 6 -n 1 bash -c '
  clang++ -std=c++20 -O2 -fPIC -fvisibility=hidden -I"$yoga" -I"$jni" -I"$out/include" \
    -c "$1" -o "$out/yoga/$(echo "$1" | shasum | cut -c1-12).o"' compile
clang++ -std=c++20 -O2 -fPIC -fvisibility=hidden -I"$yoga" -I"$yoga/yoga/node" -c "$out/yoga/Node.cpp" -o "$out/yoga/node.o"
clang++ -dynamiclib -o "$out/libyoga.dylib" "$out"/yoga/*.o
echo "$version" > "$out/yoga/version"
