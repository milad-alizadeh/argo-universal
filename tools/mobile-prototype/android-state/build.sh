#!/bin/bash
# Local Kotlin/JVM compilation only. No Gradle, Android app build, APK, emulator or network.
set -euo pipefail
cd "$(dirname "$0")/.."
studio="/Applications/Android Studio.app/Contents"
export JAVA_HOME="$studio/jbr/Contents/Home"
compiler="$studio/plugins/Kotlin/kotlinc/bin/kotlinc"
out=$PWD/.local/android-state
mkdir -p "$out"
build() {
  local app=$1 rn=$2/node_modules/react-native/ReactAndroid/src/main/java/com/facebook/react
  local -a inputs
  inputs=("$rn/modules/accessibilityinfo/AccessibilityInfoModule.kt" "$rn/modules/intent/IntentModule.kt" "$rn"/modules/core/{DeviceEventManagerModule,DefaultHardwareBackBtnHandler}.kt "$rn/bridge/JavaScriptModule.kt" "$rn/modules/appearance/AppearanceModule.kt" "$rn/views/common/UiModeUtils.kt" "$rn/modules/appstate/AppStateModule.kt" "$rn"/bridge/{Callback,LifecycleEventListener,WindowFocusChangeListener}.kt "$rn"/common/LifecycleState.kt "$rn"/module/annotations/ReactModule.kt)
  inputs+=("$rn"/views/textinput/{ReactTextInputTextWatcher,ReactTextChangedEvent,SelectionWatcher,ReactTextSelectionWatcher,ReactTextInputSelectionEvent}.kt)
  local classes="$out/$app-classes"
  mkdir -p "$classes"
  python3 android-state/keyboard-source.py "$rn/ReactRootView.java" android-state/Keyboard.java.in "$classes/Keyboard.java"
  python3 android-state/counter-source.py "$rn/views/textinput/ReactEditText.kt" "$classes/NativeCounter.kt"
  inputs+=("$classes/NativeCounter.kt")
  local modal="$rn/views/modal"
  python3 android-state/modal-source.py "$modal" "$classes/DialogKeys.kt"
  inputs+=("$classes/DialogKeys.kt" "$modal/RequestCloseEvent.kt")
  shasum -a 256 "$modal"/ReactModalHost{Manager,View}.kt "$rn/ReactRootView.java" "$classes/Keyboard.java" "${inputs[@]}" android-state/*.kt > "$out/$app.inputs"
  if [[ ! -f "$out/$app.jar" ]] || ! cmp -s "$out/$app.inputs" "$out/$app.sha256"; then
    "$JAVA_HOME/bin/javac" --release 17 -d "$classes" "$classes/Keyboard.java"
    "$compiler" -classpath "$classes" -jvm-target 17 "${inputs[@]}" android-state/*.kt -d "$out/$app.jar"
    "$JAVA_HOME/bin/jar" uf "$out/$app.jar" -C "$classes" probe
    cp "$out/$app.inputs" "$out/$app.sha256"
  fi
  printf 'initial\nblur\nfocus\nbackground\nforeground\n' | "$JAVA_HOME/bin/java" -Djava.awt.headless=true -cp "$out/$app.jar:$studio/plugins/Kotlin/kotlinc/lib/kotlin-stdlib.jar" probe.HostKt
}
build argo ../../apps/universal-app
build arena "${ARENA_ROOT:-/Users/milad/Developer/arena-mobile}"
