# Builds the iOS host, its Mac compositor and the reference app for a leased Simulator.
set -e
cd "$(dirname "$0")"
out=../.local/ios-layout
sdk=$(xcrun --sdk iphonesimulator --show-sdk-path)
target=arm64-apple-ios27.0-simulator
app() {
  mkdir -p "$out/$1.app"
  sed "s/NAME/$1/g" Info.plist > "$out/$1.app/Info.plist"
}
app Phone
app Reference
xcrun --sdk iphonesimulator clang -fobjc-arc -O2 -target $target -isysroot "$sdk" -c Server.m -o "$out/Server.o"
xcrun --sdk iphonesimulator clang -fobjc-arc -O2 -target $target -isysroot "$sdk" -c Clock.m -o "$out/Clock.o"
xcrun --sdk iphonesimulator clang -fobjc-arc -O2 -target $target -isysroot "$sdk" -c StatusBar.m -o "$out/StatusBar.o"
swift=(xcrun --sdk iphonesimulator swiftc -O -suppress-warnings -target $target -module-name Phone)
"${swift[@]}" -import-objc-header Server.h Controls.swift Host.swift "$out/Server.o" "$out/Clock.o" "$out/StatusBar.o" -o "$out/Phone.app/Phone"
"${swift[@]}" -parse-as-library Controls.swift Reference.swift -o "$out/Reference.app/Reference"
xcrun --sdk macosx clang -fobjc-arc -O2 -target arm64-apple-macosx26.0 Composite.m \
  -framework Cocoa -framework QuartzCore -framework Metal -framework ImageIO -o "$out/composite"
xcrun --sdk iphonesimulator clang -fobjc-arc -O2 -dynamiclib -target $target -isysroot "$sdk" \
  -L "$sdk/usr/lib/swift" -lswiftUIKit App.m Events.m Touch.m Keychain.m Server.m Clock.m StatusBar.m -undefined dynamic_lookup -framework UIKit -framework QuartzCore -framework Foundation -framework Security -framework CoreGraphics \
  -o "$out/libPhone.dylib"
