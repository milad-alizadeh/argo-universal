#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
source ios-argo/layout.sh
out="$PWD/.local/native-argo"
mkdir -p "$out"
app=.local/ios-app/App.app/Argo
test "$(shasum -a 256 "$app" | cut -d' ' -f1)" = 417aca618f9e807114ee15e29b441a0a01c3daaba1aa4a11924f321d72b5082c
# Keep the shared HID path without writing accessibility preferences.
sed -e '/^  for (NSString \*key in @\[ @"ApplicationAccessibilityEnabled"/,/CFSTR("com.apple.Accessibility"));/d' \
    "$layout"/Touch.m > "$out/Inspect.m"
if grep -q CFPreferencesSet "$out/Inspect.m"; then exit 1; fi
# Compile the probe protocol extension separately from the shared app host.
echo '#import "Fields.m"' > "$out/PrivateApp.m"
echo '#import "Camera.m"' >> "$out/PrivateApp.m"
echo '#import "Menu.m"' >> "$out/PrivateApp.m"
echo '#import "Trace.m"' >> "$out/PrivateApp.m"
sed -e '/^static void tell(.*{/a\
  trackLifecycle(name);
' -e '/^    scene = phone_scene();/a\
    installCameraFixture();\
    attachLocalScene(scene);
' -e '/^  \[page sceneWillEnterForeground:scene\];/a\
  tell(UISceneWillEnterForegroundNotification, scene);
' -e '/^  else if (order\[@"controls"\])/i\
  else if (order[@"camera"]) reply(cameraCommand(order[@"camera"]));\
  else if (order[@"style"]) reply(phoneStyle());\
  else if (order[@"disableAnimations"]) { [UIView setAnimationsEnabled:NO]; reply(@{@"ok":@YES}); }\
  else if (order[@"menuTransition"]) menuEndpoint(^(BOOL moving) { reply(@{@"moving":@(moving)}); });\
  else if (order[@"button"] || order[@"choice"]) reply(menuQuery(order));\
  else if (order[@"progress"]) reply(@{@"appeared":@(trace.appeared),@"released":@(trace.released)});\
  else if (order[@"trace"]) reply(traceCommand([order[@"trace"] boolValue], [order[@"motion"] boolValue]));\
  else if (order[@"editors"]) reply(editorCommand(order));
' "$layout"/App.m >> "$out/PrivateApp.m"
grep -q 'reply(editorCommand' "$out/PrivateApp.m"
# MaterialKit rejects the missing system pill settings. Omit only that
# unsupported overlay until the shared implementation supplies them.
# Simulator framebuffer screenshots exclude the physical camera cutout.
# Keep UIKit's native bar and scene safe areas. Drop only the extra black
# UIView from this probe's generated copy, before compositing any layers.
sed '/^  \[page addSubview:camera\];$/d' "$layout"/StatusBar.m > "$out/Bars.m"
grep -Fq '[page addSubview:bar];' "$out/Bars.m"
if grep -Fq 'addSubview:camera' "$out/Bars.m"; then exit 1; fi
if grep -q 'homeBar, nil,' "$out/Bars.m"; then
  echo "Unsupported home indicator: missing MaterialKit settings" >&2
  sed -i '' '/^  addHomeBar(page);/d' "$out/Bars.m"
fi
sdk=$(xcrun --sdk iphonesimulator --show-sdk-path)
xcrun --sdk iphonesimulator clang -O2 -fobjc-arc -target arm64-apple-ios27.0-simulator -DFULL_ARGO -I"$layout" -Iios-argo \
  -dynamiclib -L "$sdk/usr/lib/swift" -lswiftUIKit  "$out/PrivateApp.m" ios-argo/Navigation.m "$layout"/{Server,Clock,Keychain,Events}.m "$out/Bars.m" -undefined dynamic_lookup "$out/Inspect.m" \
  -framework AVFoundation -framework UIKit -framework Foundation -framework QuartzCore -framework Security -framework CoreGraphics -o "$out/libPhone.dylib"
xcrun --sdk macosx clang -O2 -fobjc-arc -target arm64-apple-macosx26.0 "$layout"/Composite.m \
  -framework Cocoa -framework QuartzCore -framework Metal -framework ImageIO -o "$out/composite"
exec python3 ios-argo/app.py "$@"
