#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
studio="/Applications/Android Studio.app/Contents"
export JAVA_HOME="$studio/jbr/Contents/Home"
kot="$studio/plugins/Kotlin/kotlinc"
d=../../apps/universal-app/node_modules
core=$(dirname "$(realpath "$d/expo")")/expo-modules-core
src=$core/android/src/main/java/expo/modules
rn=$d/react-native/ReactAndroid/src/main/java/com/facebook/react/modules/core
out=.local/permissions
mkdir -p "$out"
java=("$src"/interfaces/permissions/{Permissions,PermissionsStatus,PermissionsResponseListener}.java "$src/core/Promise.java" "$src"/core/interfaces/{CodedThrowable,ActivityProvider,LifecycleEventListener}.java)
kt=("$src/adapters/react/permissions/PermissionsService.kt" "$src/interfaces/permissions/PermissionsResponse.kt" "$rn"/{PermissionAwareActivity,PermissionListener}.kt permissions/*.kt)
shasum -a 256 "${java[@]}" "${kt[@]}" "$core/src/PermissionsHook.ts" "$d"/expo-camera/src/{index,ExpoCameraManager,ExpoCamera,utils/props}.ts "$d"/expo-camera/src/CameraView.tsx > "$out/inputs"
if ! cmp -s "$out/inputs" "$out/sha256" || [[ ! -f $out/classes/probe/MainKt.class ]]; then
  "$kot/bin/kotlinc" -jvm-target 17 "${java[@]}" "${kt[@]}" -d "$out/classes"
  "$JAVA_HOME/bin/javac" --release 17 -cp "$out/classes:$kot/lib/kotlin-stdlib.jar" -d "$out/classes" "${java[@]}"
  cp "$out/inputs" "$out/sha256"
fi
node permissions/compile.mjs "$core/src/PermissionsHook.ts" "$d"/expo-camera/src/{index,ExpoCameraManager,ExpoCamera,utils/props}.ts "$d"/expo-camera/src/CameraView.tsx
