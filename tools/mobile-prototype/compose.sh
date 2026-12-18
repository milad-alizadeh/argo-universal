#!/bin/bash
set -eu
cd "$(dirname "$0")"
studio="/Applications/Android Studio.app/Contents"
export JAVA_HOME="$studio/jbr/Contents/Home"
export GRADLE_USER_HOME="$PWD/.local/gradle"
kot="$studio/plugins/Kotlin/kotlinc"
mkdir -p .local/compose
if [[ ! -e .local/compose/ready || kotlin/resolve.gradle -nt .local/compose/ready ]]; then
  cp kotlin/resolve.gradle .local/compose/build.gradle
  echo "rootProject.name='probe'" > .local/compose/settings.gradle
  gradle=(~/.gradle/wrapper/dists/gradle-9.4.1-bin/*/*/bin/gradle)
  "${gradle[0]}" --no-daemon -p .local/compose libraries >&2
  touch .local/compose/ready
fi
cp=$(printf "%s:" .local/compose/jars/*.jar)
src=../../packages/kit/node_modules/@expo/ui/android/src/main/java/expo/modules/ui/SwitchView.kt
if [[ ! -f .local/compose/view.jar || "$src" -nt .local/compose/view.jar || $(find kotlin -newer .local/compose/view.jar -name '*.kt') ]]; then
  "$kot/bin/kotlinc" -jvm-target 17 -Xplugin="$kot/lib/compose-compiler-plugin.jar" -classpath "$cp" "$src" kotlin/*.kt -d .local/compose/view.jar
fi
if [[ ${1:-} == --build ]]; then exit 0; fi
exec "$JAVA_HOME/bin/java" --enable-native-access=ALL-UNNAMED -Djava.awt.headless=true -cp "$cp.local/compose/view.jar" expo.modules.ui.ProbeKt
