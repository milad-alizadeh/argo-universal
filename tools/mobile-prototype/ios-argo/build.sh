#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
source ios-argo/layout.sh
out=.local/ios-argo
ui=../../packages/kit/node_modules/@expo/ui/ios
mkdir -p "$out/Probe.app"
sed 's/NAME/Probe/g' "$layout"/Info.plist > "$out/Probe.app/Info.plist"
target=arm64-apple-ios27.0-simulator
for part in Server Clock; do
  xcrun --sdk iphonesimulator clang -fobjc-arc -O2 -target "$target" -c "$layout/$part.m" -o "$out/$part.o"
done
xcrun --sdk iphonesimulator clang -fobjc-arc -O2 -target "$target" -I"$layout" -c ios-argo/Window.m -o "$out/Window.o"
swift=(xcrun --sdk iphonesimulator swiftc -O -suppress-warnings -target "$target")
sed '/^public class AppContext/,$d' swift/ExpoModulesCore.swift > "$out/Core.swift"
"${swift[@]}" -module-name ExpoModulesCore -parse-as-library -emit-module -emit-module-path "$out/ExpoModulesCore.swiftmodule" -emit-object "$out/Core.swift" -o "$out/Core.o"
{
  sed '/^private var toggle:/,$d' swift/Toggle.swift
  sed -n '/^struct Either/,/^private var pickerHost/{ /^private var pickerHost/!p; }' swift/Picker.swift
  sed -e '/^private var buttons/,$d' -e 's/private extension EnvironmentValues/extension EnvironmentValues/' -e 's/private struct Row/struct Row/' swift/Disclosure.swift
} > "$out/Slots.swift"
"${swift[@]}" -I "$out" -import-objc-header ios-argo/Window.h "$out/Slots.swift" \
  "$ui"/{Toggle/ToggleView,Picker/PickerView,Button/Button,Button/ButtonProps}.swift \
  ios-argo/Host.swift "$out"/{Server,Clock,Core,Window}.o -o "$out/Probe.app/Probe"
xcrun --sdk macosx clang -fobjc-arc -O2 -target arm64-apple-macosx26.0 "$layout"/Composite.m \
  -framework Cocoa -framework QuartzCore -framework Metal -framework ImageIO -o "$out/composite"
