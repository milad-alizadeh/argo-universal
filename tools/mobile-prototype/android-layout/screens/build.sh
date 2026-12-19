#!/bin/bash
# Compile React Native Screens' own Android sources, as installed, for the Layoutlib host.
# Its Codegen Java comes from React Native's generator, run here on the library's specs.
set -euo pipefail
cd "$(dirname "$0")/../.."
S="/Applications/Android Studio.app/Contents"
export JAVA_HOME="$S/jbr/Contents/Home"
out=.local/android-screens
compose=.local/android-compose
app=../../apps/universal-app
screens=$(cd "$app/node_modules/react-native-screens" && pwd -P)
native=$(cd "$app/node_modules/react-native" && pwd -P)
version=$(node -p "require('$screens/package.json').version")
mkdir -p "$out"
if [[ ${1:-} == --res ]]; then echo "com.swmansion.rnscreens=$screens/android/src/main/res/base"; exit; fi
key="$version $(shasum -a 256 android-layout/screens/build.sh "$compose/libs" | shasum -a 256 | cut -d' ' -f1)"
if [[ -f $out/built && $(cat "$out/built") == "$key" ]]; then exit; fi
rm -rf "$out/codegen" "$out/classes"
codegen=$(cd "$native/node_modules/@react-native/codegen" 2>/dev/null && pwd -P || cd "$native/../@react-native/codegen" && pwd -P)
node "$codegen/lib/cli/combine/combine-js-to-schema-cli.js" "$out/schema.json" "$screens/src/fabric" >/dev/null
node "$native/scripts/generate-specs-cli.js" --platform android --schemaPath "$out/schema.json" --outputDir "$out/codegen" \
  --libraryName rnscreens --javaPackageName com.swmansion.rnscreens >/dev/null
mkdir -p "$out/config/com/swmansion/rnscreens"
cat > "$out/config/com/swmansion/rnscreens/BuildConfig.java" <<'JAVA'
package com.swmansion.rnscreens;
public final class BuildConfig {
  public static final boolean DEBUG=false;
  public static final boolean RNS_DEBUG_LOGGING=false;
  public static final boolean RNS_GAMMA_ENABLED=false;
  public static final boolean IS_NEW_ARCHITECTURE_ENABLED=true;
  public static final String LIBRARY_PACKAGE_NAME="com.swmansion.rnscreens";
}
JAVA
jars=$(printf "%s:" "$compose"/jars/*.jar)
sdk="$HOME/Library/Android/sdk/platforms/android-36"
# The state a view pushes to its shadow node is a C++ map in the library; here it is a Java map,
# as React's JNI library is not built for the Mac. Nothing else in these files changes.
rm -rf "$out/fabric"
cp -R "$screens/android/src/fabric/java" "$out/fabric"
sed -i '' 's/WritableNativeMap/JavaOnlyMap/g' "$out"/fabric/com/swmansion/rnscreens/FabricEnabled*.kt
! grep -rq WritableNativeMap "$out/fabric"
sources=("$screens/android/src/main/java" "$out/fabric" "$out/codegen/java" "$out/config")
"$S/plugins/Kotlin/kotlinc/bin/kotlinc" -nowarn -jvm-target 17 -classpath "$sdk/android.jar:$jars$compose/classes" "${sources[@]}" -d "$out/classes"
"$JAVA_HOME/bin/javac" -proc:none -nowarn -cp "$out/classes:$sdk/android.jar:$jars$compose/classes" -d "$out/classes" $(find "$out/codegen" "$out/config" -name '*.java')
echo "$key" > "$out/built"
