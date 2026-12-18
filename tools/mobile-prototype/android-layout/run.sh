#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
S="/Applications/Android Studio.app/Contents"
J="$S/jbr/Contents/Home/bin"
L="$S/plugins/design-tools"
D="$L/resources/layoutlib/data"
A="$S/plugins/android/lib"
out=.local/android-layout
mkdir -p "$out"
bash android-layout/animation/build.sh
bash android-layout/editor/build.sh
CP="$out/watcher.jar:$out/core.jar:$out/fresco-ui-core.jar:$out/replay.jar:$L/lib/layoutlib.jar:$A/layoutlib-api.jar:$D/layoutlib-extensions.jar:$D/framework_res.jar:$A/*:$S/lib/*"
if [[ android-layout/ArenaWindow.java -nt "$out/SearchDialog.class" || android-layout/GuestWindow.java -nt "$out/GuestWindow.class" || android-layout/LayoutHost.java -nt "$out/LayoutHost.class" || android-layout/LibraryResources.java -nt "$out/LayoutHost.class" || "$out/watcher.jar" -nt "$out/Editor.class" || "$out/replay.jar" -nt "$out/Editor.class" || android-layout/IconButton.java -nt "$out/IconButton.class" || android-layout/WindowBounds.java -nt "$out/android/view/WindowBounds.class" || ! -f "$out/Editor.class" || android-layout/Editor.java -nt "$out/Editor.class" || "$L/lib/layoutlib.jar" -nt "$out/Editor.class" ]]; then
  "$J/javac" -proc:none -cp "$out:$CP" -d "$out" android-layout/Editor.java android-layout/LayoutHost.java android-layout/LibraryResources.java android-layout/GuestWindow.java android-layout/ArenaWindow.java android-layout/WindowBounds.java android-layout/IconButton.java
fi
if [[ ${1:-} == --compile ]]; then exit 0; fi
exec "$J/java" -Djava.awt.headless=true -XX:ErrorFile="$out/hs_err_pid%p.log" -cp "$out:$CP" Editor "$D" "$HOME/Library/Android/sdk/platforms/android-36/build.prop" "$@"
