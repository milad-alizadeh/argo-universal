#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
out="$PWD/.local/ios-input"
mkdir -p "$out"
# Extend a private copy only. No accessibility preferences, no cutout overlay.
sed '/^  for key in \["ApplicationAccessibilityEnabled"/,/^  }$/d' ios-layout/Touch.swift > "$out/Touch.swift"
if grep -q 'CFPreferencesSet' "$out/Touch.swift"; then exit 1; fi
sed '/^  page.addSubview(camera)$/d' ios-layout/StatusBar.swift > "$out/StatusBar.swift"
sed '/^  if let prefix = order\["layers"\]/i\
  if let edit = order["editor"] as? [String: Any] { return reply(editorOrder(edit)) }
' ios-layout/App.swift > "$out/App.swift"
grep -q 'reply(editorOrder' "$out/App.swift"
version=$(xcrun --sdk iphonesimulator --show-sdk-version)
xcrun --sdk iphonesimulator swiftc -j 1 -O -suppress-warnings -target "arm64-apple-ios${version%%.*}.0-simulator" \
  -module-name Phone -enable-experimental-feature Extern -parse-as-library -emit-library \
  ios-layout/{Private,Server,Clock,Events,Keychain}.swift "$out"/{App,Touch,StatusBar}.swift ios-input/Editor.swift \
  -Xlinker -undefined -Xlinker dynamic_lookup -o "$out/libInput.dylib"
