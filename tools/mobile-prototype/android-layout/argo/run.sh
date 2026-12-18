#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
S="/Applications/Android Studio.app/Contents"
export JAVA_HOME="$S/jbr/Contents/Home"
J="$JAVA_HOME/bin"
L="$S/plugins/design-tools"
D="$L/resources/layoutlib/data"
A="$S/plugins/android/lib"
out=.local/android-argo
lib="$L/lib/layoutlib.jar"
sdk="$HOME/Library/Android/sdk/platforms/android-36"
CP="$out:$out/argo.jar:$out/splash.jar:$out/core.jar:$lib:$A/layoutlib-api.jar:$D/layoutlib-extensions.jar:$D/framework_res.jar:$A/*:$S/lib/*"
if [[ ${PROBE_COMPOSE:-} == 1 ]]; then
  if [[ ${1:-} == --compile ]]; then bash android-layout/compose/build.sh; fi
  CP="$out:$out/argo.jar:$out/splash.jar:$(cat .local/android-compose/classpath)"
fi
if [[ ${1:-} == --compile ]]; then
  cache="$HOME/.gradle/caches/modules-2/files-2.1/androidx.core"
  splash=("$cache"/core-splashscreen/1.2.0/*/*.aar)
  core=("$cache"/core/1.18.0/*/*.aar)
  for name in splash core; do
    file=${!name}
    if [[ ! -s "$out/$name.jar" || "$file" -nt "$out/$name.jar" ]]; then
      unzip -p "$file" classes.jar > "$out/$name.jar"
    fi
  done
  main=$(bash android-layout/argo/generate.sh)
  dirname "$main" > "$out/generated"
  modules=../../apps/universal-app/node_modules
  rn="$modules/react-native/ReactAndroid/src/main/java/com/facebook/react"
  python3 android-layout/activity/back-source.py "$rn" "$out"
  python3 - "$modules/expo/android/src/main/java/expo/modules/ReactActivityDelegateWrapper.kt" "$out/Wrapper.kt" <<'PY'
from pathlib import Path
import sys
src,out=map(Path,sys.argv[1:])
text=src.read_text()
start=text.index('  override fun onBackPressed(): Boolean {')
body=text[start:text.index('\n  }',start)+4]
assert 'delegate.onBackPressed()' in body
out.write_text(Path('android-layout/argo/Wrapper.kt.in').read_text().replace('    // BACK',body))
PY
  inputs=("$main" "$modules/expo-splash-screen/android/src/main/java/expo/modules/splashscreen/SplashScreenManager.kt" "$out"/{Wrapper,BackSpec,ReactDelegate}.kt android-layout/argo/*.kt android-layout/activity/{Defaults,Delegate,ActivityContext}.kt)
  inputs+=(android-state/{Readable,Proguard}.kt android-layout/navigation/UiThreadUtil.kt)
  inputs+=("$rn"/modules/core/{DeviceEventManagerModule,DefaultHardwareBackBtnHandler}.kt "$rn"/bridge/JavaScriptModule.kt "$rn"/module/annotations/ReactModule.kt)
  java=("$out"/{ReactActivity,ActivityBack}.java android-layout/activity/Build.java)
  host=(android-layout/{GuestWindow,LayoutHost,LibraryResources,WindowBounds}.java)
  entry=(android-layout/Internals.kt android-layout/ArgoHost.kt)
  shasum -a 256 "${inputs[@]}" "${java[@]}" "${host[@]}" "${entry[@]}" android-layout/argo/run.sh > "$out/inputs"
  if ! cmp -s "$out/inputs" "$out/built" || [[ ! -f "$out/ArgoHost.class" || "$lib" -nt "$out/built" ]]; then
    "$S/plugins/Kotlin/kotlinc/bin/kotlinc" -jvm-target 17 -classpath "$lib:$out/splash.jar:$out/core.jar:$sdk/android.jar" "${inputs[@]}" "${java[@]}" -d "$out/argo.jar"
    "$J/javac" -proc:none -cp "$CP" -d "$out" "${java[@]}" "${host[@]}"
    # The host's entry, in Kotlin, against the Java above and the app's classes.
    "$S/plugins/Kotlin/kotlinc/bin/kotlinc" -nowarn -jvm-target 17 -classpath "$CP" "${entry[@]}" -d "$out"
    cp "$out/inputs" "$out/built"
  fi
  if [[ ${PROBE_COMPOSE:-} == 1 ]]; then
    source_file=android-layout/argo/ActivityContent.java
    if [[ "$source_file" -nt "$out/ActivityContent.class" || "$out/built" -nt "$out/ActivityContent.class" || .local/android-compose/built -nt "$out/ActivityContent.class" ]]; then
      "$J/javac" -proc:none -cp "$CP" -d "$out" "$source_file"
    fi
    # Jars, because the JVM's class archive does not take class directories.
    pack() { if [[ ! -s "$out/$1" || -n $(find "${@:3}" -newer "$out/$1" -print -quit) ]]; then
      "$J/jar" --create --no-compress --file "$out/$1.new" -C "$2" . && mv "$out/$1.new" "$out/$1"; fi; }
    if [[ ! -s "$out/host-classes.jar" || "$out/ActivityContent.class" -nt "$out/host-classes.jar" || "$out/ArgoHost.class" -nt "$out/host-classes.jar" ]]; then
      (cd "$out" && "$J/jar" --create --no-compress --file host-classes.jar $(find . -name "*.class" -not -path "./source.*"))
    fi
    pack compose-classes.jar .local/android-compose/classes .local/android-compose/classes
    pack screens-classes.jar .local/android-screens/classes .local/android-screens/classes
    pack svg-classes.jar .local/android-svg/classes .local/android-svg/classes
  fi
  exit
fi
# The app's own theme and resources, as its prebuild wrote them.
jvm=()
if [[ ${PROBE_COMPOSE:-} == 1 ]]; then
  export PROBE_APP_RES="$(cat "$out/generated")/res"
  CP="$out/host-classes.jar:$out/argo.jar:$out/splash.jar:$(sed -e "s|[^:]*android-compose/classes|$out/compose-classes.jar|" -e "s|[^:]*android-screens/classes|$out/screens-classes.jar|" -e "s|[^:]*android-svg/classes|$out/svg-classes.jar|" .local/android-compose/classpath)"
  # A small young heap: by default the JVM sizes its heap for the whole Mac and keeps garbage resident.
  jvm=(-Dprobe.height=1704 -XX:+UseSerialGC -Xms96m -Xmn32m -Xmx768m -XX:MinHeapFreeRatio=10 -XX:MaxHeapFreeRatio=20)
  # The classes a launch loads and links, kept by the JDK between launches. Its notices must not
  # enter the protocol on standard output. A cache that does not match the jars is ignored.
  quiet=(-Xlog:disable -Xlog:all=error:stderr)
  case ${PROBE_AOT:-use} in
    record) jvm+=(-XX:AOTCacheOutput="$out/argo.aot.new" "${quiet[@]}") ;;
    use) if [[ -s "$out/argo.aot" ]]; then jvm+=(-XX:AOTCache="$out/argo.aot" "${quiet[@]}"); fi ;;
  esac
fi
export PROBE_STATE_JARS=".local/android-state/argo.jar:$S/plugins/Kotlin/kotlinc/lib/kotlin-stdlib.jar"
exec "$J/java" -Djava.awt.headless=true ${jvm[@]+"${jvm[@]}"} ${PROBE_JVM_FLAGS:-} -XX:ErrorFile="$out/hs_err_pid%p.log" -cp "$CP" ArgoHost "$D" "$sdk/build.prop"
