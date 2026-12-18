# The native Argo probe instruments the Objective-C entry point and its JSONL
# driver. Keep this pair together while ios-layout uses the Swift protocol.
revision=5ca41f0f4a1faefda7c413e2b9a98432021d76b1
layout="$PWD/.local/argo-layout-$revision"
if [[ ! -d "$layout" ]]; then
  mkdir -p .local
  stage=$(mktemp -d "$PWD/.local/argo-layout.XXXXXXXX")
  git -C ../.. archive "$revision:tools/mobile-prototype/ios-layout" \
    App.m Server.h Server.m Clock.m Keychain.m Events.m Touch.m StatusBar.m \
    Composite.m Info.plist phone.py run.py | tar -xf - -C "$stage"
  mv "$stage" "$layout"
fi
