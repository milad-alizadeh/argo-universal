#!/bin/bash
set -eu
sdk="$1/lifecycle"
src="$2/Libraries/LinkingIOS"
here=$(cd "$(dirname "$0")" && pwd)
for file in RCTLinkingPlugins React/RCTLog UIKit/UIUserActivity; do echo '#pragma once' >"$sdk/$file.h"; done
cp "$src/RCTLinkingManager.h" "$sdk/React/"
clang++ -Wno-nullability-completeness -std=c++20 -fobjc-arc -O2 -I"$sdk" -I"$src" -c "$here/Link.mm" -o "$1/Link.o"
(cd "$2"; shasum -a 256 Libraries/LinkingIOS/RCTLinkingManager.{mm,h} Libraries/Linking/Linking.js) >"$sdk/link.sha256"
