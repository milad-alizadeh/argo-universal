#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
out="$PWD/.local/ios-input"
mkdir -p "$out"
# Extend a private copy only. No accessibility preferences, no cutout overlay.
sed '/^  for key in \["ApplicationAccessibilityEnabled"/,/^  }$/d' ios-layout/Touch.swift > "$out/Touch.swift"
# Some UIKit key views expose the selector without formal protocol conformance.
sed -i '' 's/let name = (node as? UIAccessibilityIdentification)?.accessibilityIdentifier ?? ""/let name = node.responds(to: sel_getUid("accessibilityIdentifier")) ? (node.value(forKey: "accessibilityIdentifier") as? String ?? "") : ""/' "$out/Touch.swift"
if grep -q 'CFPreferencesSet' "$out/Touch.swift"; then exit 1; fi
sed '/^  page.addSubview(camera)$/d' ios-layout/StatusBar.swift > "$out/StatusBar.swift"
sed '/^  if let prefix = order\["layers"\]/i\
  if let edit = order["editor"] as? [String: Any] { return editAndObserve(edit, reply) }
' ios-layout/App.swift > "$out/App.swift"
sed -i '' '/^    connectScene(application)$/a\
    observeScene()
' "$out/App.swift"
grep -q 'observeScene()' "$out/App.swift"
grep -q 'editAndObserve(edit, reply)' "$out/App.swift"
version=$(xcrun --sdk iphonesimulator --show-sdk-version)
xcrun --sdk iphonesimulator swiftc -j 1 -O -suppress-warnings -target "arm64-apple-ios${version%%.*}.0-simulator" \
  -module-name Phone -enable-experimental-feature Extern -parse-as-library -emit-library \
  ios-layout/{Private,Server,Clock,Events,Keychain}.swift "$out"/{App,Touch,StatusBar}.swift ios-input/{Editor,Appearance,Motion,Contact}.swift \
  -Xlinker -undefined -Xlinker dynamic_lookup -o "$out/libInput.dylib"
