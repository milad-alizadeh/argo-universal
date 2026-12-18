#!/bin/bash
# Build the Expo UI tree host. Prints nothing; writes .local/android-compose.
set -euo pipefail
cd "$(dirname "$0")/../.."
S="/Applications/Android Studio.app/Contents"
export JAVA_HOME="$S/jbr/Contents/Home"
L="$S/plugins/design-tools"
D="$L/resources/layoutlib/data"
A="$S/plugins/android/lib"
K="$S/plugins/Kotlin/kotlinc"
out=.local/android-compose
sdk="$HOME/Library/Android/sdk/platforms/android-36"
kit=../../packages/kit/node_modules/@expo/ui
ui=("$kit"/local-maven-repo/expo/modules/ui/expo.modules.ui/*/expo.modules.ui-*.aar)
version=$(node -p "require('$kit/../../expo-modules-core/package.json').version" 2>/dev/null ||
  node -p "require(require.resolve('expo-modules-core/package.json',{paths:['../../apps/universal-app']})).version")
# Expo ships expo-modules-core as source. Use the classes a local Gradle build of this version left behind.
core=
if [[ -f $out/libs ]]; then
  read -r _ cached < "$out/libs"
  if [[ -f $cached ]] && unzip -p "$cached" expo/modules/BuildConfig.class 2>/dev/null | grep -aq "$version"; then
    core=$cached
  fi
fi
if [[ -z $core ]]; then
  for jar in "$HOME"/.gradle/caches/*/transforms/*/transformed/classes.jar; do
    if unzip -p "$jar" expo/modules/BuildConfig.class 2>/dev/null | grep -aq "$version"; then core=$jar; break; fi
  done
fi
[[ -n $core ]] || { echo "No built expo-modules-core $version in the local Gradle cache" >&2; exit 1; }
mkdir -p "$out/classes"
if [[ ! -f $out/libs || $(cat "$out/libs") != "${ui[0]} $core" || $core -nt $out/libs || android-layout/compose/libs.py -nt $out/libs || ${ui[0]} -nt $out/libs ]]; then
  rm -rf "$out/jars" "$out/r" "$out/res"
  python3 android-layout/compose/libs.py "$out" "${ui[0]}" "$core" "$(bash android-layout/screens/build.sh --res)"
  "$JAVA_HOME/bin/javac" -nowarn -d "$out/classes" $(find "$out/r" -name R.java)
  echo "${ui[0]} $core" > "$out/libs"
fi
jars=$(printf "%s:" "$out"/jars/*.jar)
lib="$L/lib/layoutlib.jar"
CP="$out/classes:.local/android-screens/classes:.local/android-svg/classes:$jars$lib:$A/layoutlib-api.jar:$D/layoutlib-extensions.jar:$D/framework_res.jar:$A/*:$S/lib/*"
# React's own Arguments, with its two factories making Java maps: the C++ ones need React's JNI library.
native=$(realpath ../../apps/universal-app/node_modules/react-native)/ReactAndroid/src/main/java/com/facebook/react/bridge
sed -e 's/createArray(): WritableArray = WritableNativeArray()/createArray(): WritableArray = JavaOnlyArray()/' \
    -e 's/createMap(): WritableMap = WritableNativeMap()/createMap(): WritableMap = JavaOnlyMap()/' "$native/Arguments.kt" > "$out/Arguments.kt.new"
grep -q 'JavaOnlyMap()' "$out/Arguments.kt.new" && grep -q 'JavaOnlyArray()' "$out/Arguments.kt.new"
cmp -s "$out/Arguments.kt.new" "$out/Arguments.kt" || mv "$out/Arguments.kt.new" "$out/Arguments.kt"
kotlin=(android-layout/compose/{Tree,ViewEvent,ShadowNodeProxy}.kt "$out/Arguments.kt")
java=(android-layout/compose/ComposeHost.java android-layout/react/{ReactTree,HostReactContext,SoLoader,ReactLoader,ScreensActivity,TextState,HostRootView}.java android-layout/{LayoutHost,LibraryResources,WindowBounds}.java android-layout/activity/Build.java)
# Layoutlib leaves this framework class out; an EditText's emoji support extends it. Android's own source,
# less an annotation Layoutlib leaves out too.
wrapper=$(printf '%s\n' "$HOME"/Library/Android/sdk/sources/android-*/android/view/inputmethod/InputConnectionWrapper.java | tail -1)
[[ -f $wrapper ]] || { echo "No Android SDK sources: install one with Android Studio's SDK Manager" >&2; exit 1; }
mkdir -p "$out/framework"
sed -e '/^import android.annotation.CallbackExecutor;$/d' -e 's/@CallbackExecutor //' "$wrapper" > "$out/framework/InputConnectionWrapper.java"
java+=("$out/framework/InputConnectionWrapper.java")
bash android-layout/react/yoga.sh
bash android-layout/screens/build.sh
screens=.local/android-screens/classes
bash android-layout/svg/build.sh
shasum -a 256 "${kotlin[@]}" "${java[@]}" "$out/libs" android-layout/compose/build.sh > "$out/inputs"
if ! cmp -s "$out/inputs" "$out/built" || [[ $lib -nt $out/built ]]; then
  "$K/bin/kotlinc" -nowarn -jvm-target 17 -classpath "$out/classes:$jars$sdk/android.jar" "${kotlin[@]}" -d "$out/classes"
  "$JAVA_HOME/bin/javac" -proc:none -nowarn -cp "$CP" -d "$out/classes" "${java[@]}"
  cp "$out/inputs" "$out/built"
fi
echo "$CP" > "$out/classpath"
if [[ ${1:-} == --run ]]; then
  exec "$JAVA_HOME/bin/java" -Djava.awt.headless=true -cp "$CP" ComposeHost "$D" "$sdk/build.prop"
fi
