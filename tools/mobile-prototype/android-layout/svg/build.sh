#!/bin/bash
# Compile react-native-svg's own Android sources, as installed, for the Layoutlib host. Its
# Codegen Java comes from React Native's generator, run here on the library's specs.
set -euo pipefail
cd "$(dirname "$0")/../.."
export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
out=.local/android-svg
compose=.local/android-compose
svg=$(cd ../../packages/kit/node_modules/react-native-svg && pwd -P)
native=$(cd ../../apps/universal-app/node_modules/react-native && pwd -P)
version=$(node -p "require('$svg/package.json').version")
mkdir -p "$out"
key="$version $(shasum -a 256 android-layout/svg/build.sh "$compose/libs" | shasum -a 256 | cut -d' ' -f1)"
if [[ -f $out/built && $(cat "$out/built") == "$key" ]]; then exit; fi
rm -rf "$out/codegen" "$out/classes" "$out/config"
codegen=$(cd "$native/../@react-native/codegen" && pwd -P)
node "$codegen/lib/cli/combine/combine-js-to-schema-cli.js" "$out/schema.json" "$svg/src/fabric" >/dev/null
node "$native/scripts/generate-specs-cli.js" --platform android --schemaPath "$out/schema.json" --outputDir "$out/codegen" \
  --libraryName rnsvg --javaPackageName com.horcrux.svg >/dev/null
mkdir -p "$out/config/com/horcrux/svg" "$out/classes"
cat > "$out/config/com/horcrux/svg/BuildConfig.java" <<'JAVA'
package com.horcrux.svg;
public final class BuildConfig {
  public static final boolean DEBUG=false;
  public static final boolean IS_NEW_ARCHITECTURE_ENABLED=true;
}
JAVA
jars=$(printf "%s:" "$compose"/jars/*.jar)
sdk="$HOME/Library/Android/sdk/platforms/android-36"
"$JAVA_HOME/bin/javac" -proc:none -nowarn -cp "$sdk/android.jar:$jars$compose/classes" -d "$out/classes" \
  $(find "$svg/android/src/main/java" "$out/codegen" "$out/config" -name '*.java')
echo "$key" > "$out/built"
