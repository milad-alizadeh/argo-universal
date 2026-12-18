#!/bin/bash
set -eu
src="$2/React/CoreModules"
out="$1"
sdk="$out/lifecycle"
here=$(cd "$(dirname "$0")" && pwd)
for file in RCTBridgeProxy RCTDefines RCTLog RCTUIManager; do echo '#pragma once' >"$sdk/React/$file.h"; done
# Declare notification/category keys and unused generated-spec selectors.
python3 - "$src/RCTAccessibilityManager.mm" >"$sdk/MotionKeys.h" <<'PY'
import re,sys
source=open(sys.argv[1]).read()
for name in sorted(set(re.findall(r'\bUI(?:Accessibility|ContentSizeCategory)\w+\b(?!\()',source))):
    print('APP_EVENT('+name+');')
print('namespace JS::NativeAccessibilityManager { struct SpecSetAccessibilityContentSizeMultipliersJSMultipliers {')
for name in sorted(set(re.findall(r'JSMultipliers\.(\w+)\(',source))):
    print('std::optional<double> '+name+'(){abort();}')
print('}; }')
PY
clang++ -std=c++20 -fobjc-arc -O2 -I"$sdk" -I"$src" -c "$here/Motion.mm" -o "$out/Motion.o"
(cd "$src"; shasum -a 256 RCTAccessibilityManager.{mm,h} RCTAccessibilityManager+Internal.h) >"$sdk/motion.sha256"
