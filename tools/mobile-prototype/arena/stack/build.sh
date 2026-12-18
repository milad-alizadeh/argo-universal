#!/bin/bash
set -eu
out=$1
source_dir="$2/node_modules/react-native-screens/ios/gamma/stack"
inc="$out/stack-include"
mkdir -p "$inc"
units=(host/RNSStackOperationCoordinator host/RNSStackHostComponentView
       screen/RNSStackScreenComponentView screen/RNSStackScreenComponentEventEmitter
       host/RNSStackOperation host/RNSStackNavigationController screen/RNSStackScreenController)
for unit in "${units[@]}"; do
  ln -sfn "$source_dir/$unit.h" "$inc/${unit##*/}.h"
done
flags=(-fobjc-arc -O2 -std=c++20 -I"$inc" -Istack/cpp -Istack -I../input -include stack/Controllers.h)
for unit in "${units[@]}"; do
  # Use unchanged translation units with a private framework header search path.
  clang++ "${flags[@]}" -x objective-c++ -c - -o "$out/${unit##*/}.stack.o" < "$source_dir/$unit.mm"
done
(cd "$source_dir"; shasum -a 256 "${units[@]/%/.mm}" "${units[@]/%/.h}") >"$out/stack.sha256"
clang++ "${flags[@]}" -c stack/runtime.mm -o "$out/runtime.stack.o"
