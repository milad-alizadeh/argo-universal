#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
studio="/Applications/Android Studio.app/Contents"
export JAVA_HOME="$studio/jbr/Contents/Home"
rn="${ARENA_ROOT:-/Users/milad/Developer/arena-mobile}/node_modules/react-native/ReactAndroid/src/main/java/com/facebook/react/animated"
inputs=("$rn"/{FrameBasedAnimationDriver,AnimationDriver}.kt android-layout/animation/*.kt)
jar=.local/android-layout/replay.jar
mkdir -p .local/android-layout
shasum -a 256 "${inputs[@]}" > "$jar.inputs"
if [[ ! -f "$jar" ]] || ! cmp -s "$jar.inputs" "$jar.sha256"; then
  "$studio/plugins/Kotlin/kotlinc/bin/kotlinc" -jvm-target 17 "${inputs[@]}" -include-runtime -d "$jar"
  cp "$jar.inputs" "$jar.sha256"
fi
