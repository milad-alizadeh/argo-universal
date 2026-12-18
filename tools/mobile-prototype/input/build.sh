#!/bin/bash
set -eu
here=$(cd "$(dirname "$0")" && pwd)
out=$1
src=$(cd "$2/Libraries/Text/TextInput" && pwd)
mkdir -p "$out/sdk" "$out/single"
ln -sfn "$src/Singleline" "$out/single/React"
ln -sfn "$src" "$out/sdk/React"
flags=(-O2 -fobjc-arc -I"$here" -I"$out/sdk")
clang++ "${flags[@]}" -std=c++20 -c "$src/RCTBackedTextInputDelegateAdapter.mm" -o "$out/adapter.o"
clang++ "${flags[@]}" -I"$out/single" -std=c++20 -c "$src/Singleline/RCTUITextField.mm" -o "$out/singleline.o"
clang "${flags[@]}" -I"$out/single" -c "$here/field.m" -o "$out/field.o"
