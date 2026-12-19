# Builds the iOS host, its Mac compositor and the reference app for a leased Simulator, against
# whichever iOS Simulator SDK the selected Xcode has.
set -e
cd "$(dirname "$0")"
out=../.local/ios-layout
version=$(xcrun --sdk iphonesimulator --show-sdk-version)
target=arm64-apple-ios${version%%.*}.0-simulator
app() {
  mkdir -p "$out/$1.app"
  sed -e "s/NAME/$1/g" -e "s/SDK/$version/g" -e "s/MINIMUM/${version%%.*}.0/g" Info.plist > "$out/$1.app/Info.plist"
}
app Phone
app Reference
# Extern lets Swift name a C symbol for dyld's interpose table; see the README, "Shims".
swift=(xcrun --sdk iphonesimulator swiftc -O -suppress-warnings -target "$target" -module-name Phone
  -enable-experimental-feature Extern)
shared=(Private.swift Server.swift Clock.swift StatusBar.swift)
"${swift[@]}" "${shared[@]}" Controls.swift Host.swift -o "$out/Phone.app/Phone"
"${swift[@]}" -parse-as-library Controls.swift Reference.swift -o "$out/Reference.app/Reference"
"${swift[@]}" -parse-as-library -emit-library "${shared[@]}" App.swift Events.swift Touch.swift Keychain.swift \
  -Xlinker -undefined -Xlinker dynamic_lookup -o "$out/libPhone.dylib"
xcrun --sdk macosx swiftc -O -suppress-warnings Composite.swift -o "$out/composite"
