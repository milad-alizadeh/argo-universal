set -e
dir="$PWD/.local"
src="../../packages/kit/node_modules/expo-glass-effect/ios"
export CLANG_MODULE_CACHE_PATH="$dir/modules"
compile() {
  swiftc -target arm64-apple-macosx26.0 -O -I "$dir" -L "$dir" -emit-library "$@" -Xlinker -rpath -Xlinker @loader_path
}
for m in UIKit ExpoModulesCore React;do
  deps=()
  if [[ $m == ExpoModulesCore ]];then deps=(-lUIKit);fi
  compile -module-name "$m" -emit-module -emit-module-path "$dir/$m.swiftmodule" "swift/$m.swift" "${deps[@]}" -o "$dir/lib$m.dylib" -Xlinker -install_name -Xlinker "@rpath/lib$m.dylib"
done
compile -module-name ProbeGlass "$src/GlassView.swift" "$src/GlassStyle.swift" swift/Scanner.swift ../../packages/kit/node_modules/@expo/ui/ios/TextFieldView.swift swift/Address.swift ../../apps/universal-app/node_modules/expo-camera/ios/Common/BarcodeUtils.swift swift/Entry.swift swift/Toggle.swift swift/Disclosure.swift ../../packages/kit/node_modules/@expo/ui/ios/Button/Button{,Props}.swift swift/Picker.swift ../../packages/kit/node_modules/@expo/ui/ios/Picker/PickerView.swift ../../packages/kit/node_modules/@expo/ui/ios/Toggle/ToggleView.swift -lUIKit -lExpoModulesCore -lReact -o "$dir/libProbeGlass.dylib" -Xlinker -install_name -Xlinker @rpath/libProbeGlass.dylib
