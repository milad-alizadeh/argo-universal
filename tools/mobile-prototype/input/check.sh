#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
check_field() {
  local out="$PWD/.local/check-$1" rn="$2/node_modules/react-native"
  bash input/build.sh "$out" "$rn"
  clang -fobjc-arc input/check.m "$out"/{field,adapter,singleline}.o -framework AppKit -lc++ -o "$out/test"
  "$out/test" 2>"$out/events"
  diff -u input/expected.txt "$out/events"
  shasum -a 256 "$rn/Libraries/Text/TextInput/"{Singleline/RCTUITextField,RCTBackedTextInputDelegateAdapter}.mm
}
check_field argo ../../apps/universal-app
check_field arena "${ARENA_ROOT:-/Users/milad/Developer/arena-mobile}"
