#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
studio="/Applications/Android Studio.app/Contents"
export JAVA_HOME="$studio/jbr/Contents/Home"
rn="${ARENA_ROOT:-/Users/milad/Developer/arena-mobile}/node_modules/react-native/ReactAndroid/src/main/java/com/facebook/react/views/textinput"
out=.local/android-layout
mkdir -p "$out"
python3 android-state/counter-source.py "$rn/ReactEditText.kt" "$out/NativeCounter.kt"
python3 android-layout/editor/selection.py "$rn/ReactEditText.kt" "$out/MountedEditor.kt"
inputs=("$out/MountedEditor.kt" "$rn"/{ReactTextInputTextWatcher,ReactTextChangedEvent,SelectionWatcher,ReactTextSelectionWatcher,ReactTextInputSelectionEvent}.kt)
main="${ARENA_ROOT:-/Users/milad/Developer/arena-mobile}/android/app/src/main/java/com/arenaclub/mobile/MainActivity.kt"
svg="${ARENA_ROOT:-/Users/milad/Developer/arena-mobile}/node_modules/react-native-svg/android/src/main/java/com/horcrux/svg"
vectors=("$svg"/{PathView,PathParser,RNSVGMarkerPosition,ViewBox,CircleView,RectView,SVGLength}.java android-layout/svg/*.java)
inputs+=("${vectors[@]}")
python3 android-state/modal-source.py "$rn/../modal" "$out/DialogKeys.kt" --layoutlib
inputs+=(android-state/ViewUtil.kt "$out/DialogKeys.kt" "$rn/../modal/RequestCloseEvent.kt")
python3 android-layout/activity/back-source.py "$rn/../.." "$out"
inputs+=("$out/BackSpec.kt" android-state/Proguard.kt "$rn"/../../modules/core/{DeviceEventManagerModule,DefaultHardwareBackBtnHandler}.kt "$rn/../../bridge/JavaScriptModule.kt" "$rn/../../module/annotations/ReactModule.kt")
inputs+=("$main" android-layout/activity/*.kt android-layout/activity/Build.java "$out"/{ReactActivity.java,ActivityBack.java,ReactDelegate.kt})
inputs+=(android-state/{Text,Maps,Readable,TextUI}.kt "$out/NativeCounter.kt" android-layout/editor/LiveWatcher.kt)
ui="$rn/../../uimanager"
inputs+=("$ui"/drawable/{BackgroundDrawable,BorderDrawable}.kt "$ui"/{FloatUtil,LengthPercentage,Spacing}.kt)
inputs+=("$ui"/style/{BorderColors,BorderInsets,BorderRadiusStyle,BorderStyle,ComputedBorderRadius,CornerRadii,LogicalEdge}.kt)
inputs+=("$ui"/../../yoga/{YogaConstants.kt,YogaValue.kt,YogaUnit.java})
inputs+=("$rn"/../image/{ImageResizeMode,ScaleTypeStartInside}.kt)
inputs+=("$rn"/../text/internal/span/{ReactSpan,CustomLineHeightSpan}.kt)
inputs+=("$ui"/{TouchTargetHelper,PointerEvents,ReactPointerEventsView,ReactCompoundView,ReactCompoundViewGroup,ReactOverflowView,ReactOverflowViewWithInset}.kt "$ui/../touch/ReactHitSlopView.kt" android-layout/navigation/*.kt)
inputs+=("$ui/../views/view/ViewGroupClickEvent.kt")
inputs+=("$ui"/{JSTouchDispatcher,common/UIManagerType,events/TouchEvent,events/TouchEventType,events/TouchEventCoalescingKeyHelper,events/EventCategoryDef}.kt "$ui/../common/annotations/UnstableReactNativeAPI.kt")
cache="$HOME/.gradle/caches/modules-2/files-2.1"
aar=("$cache"/androidx.core/core/1.18.0/*/core-1.18.0.aar)
annotation=("$cache"/androidx.annotation/annotation-jvm/1.8.1/*/annotation-jvm-1.8.1.jar)
if [[ ! -s "$out/core.jar" || "$aar" -nt "$out/core.jar" ]]; then
  unzip -p "$aar" classes.jar > "$out/core.jar"
fi
fresco=("$cache"/com.facebook.fresco/ui-core/3.6.0/*/ui-core-3.6.0.aar)
if [[ ! -s "$out/fresco-ui-core.jar" || "$fresco" -nt "$out/fresco-ui-core.jar" ]]; then
  unzip -p "$fresco" classes.jar > "$out/fresco-ui-core.jar"
fi
jar="$out/watcher.jar"
lib="$studio/plugins/design-tools/lib/layoutlib.jar"
shasum -a 256 "$out/fresco-ui-core.jar" "$out/core.jar" "$annotation" "${inputs[@]}" > "$jar.inputs"
if [[ ! -f "$out/com/facebook/react/ReactActivity.class" || "$out/replay.jar" -nt "$jar" || ! -f "$jar" || "$lib" -nt "$jar" ]] || ! cmp -s "$jar.inputs" "$jar.sha256"; then
  "$studio/plugins/Kotlin/kotlinc/bin/kotlinc" -jvm-target 17 -classpath "$lib:$out/replay.jar:$out/core.jar:$out/fresco-ui-core.jar:$annotation:$HOME/Library/Android/sdk/platforms/android-36/android.jar" "${inputs[@]}" -d "$jar"
  "$JAVA_HOME/bin/javac" -proc:none --release 17 -classpath "$lib:$jar:$out/replay.jar:$HOME/Library/Android/sdk/platforms/android-36/android.jar" -d "$out" "${vectors[@]}" android-layout/activity/Build.java "$out"/{ReactActivity.java,ActivityBack.java} "$ui/../../yoga/YogaUnit.java"
  cp "$jar.inputs" "$jar.sha256"
fi
