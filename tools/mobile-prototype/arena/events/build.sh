#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
root=${ARENA_ROOT:-/Users/milad/Developer/arena-mobile}
rn="$root/node_modules/react-native/ReactCommon"
out="$PWD/.local/events"
mkdir -p "$out"
flags=(-DNDEBUG -std=c++20 -O2 -fvisibility=hidden -Ievents -I"$rn/react/renderer/components/view/platform/cxx" -I"$rn/react/renderer/components/view" -I"$out" -I"$rn" -I"$rn/jsi" -I"$rn/react/renderer/graphics/platform/ios" -I"$root/ios/Pods/Headers/Public/ReactNativeDependencies" -DFOLLY_NO_CONFIG -DFOLLY_MOBILE=1 -DFOLLY_USE_LIBCPP=1 -DFOLLY_CFG_NO_COROUTINES=1)
emitter=react/renderer/components/view/BaseViewEventEmitter
cp "$rn/$emitter.h" "$out/"
sources=(jsi/jsi/jsi.cpp jsc/JSCRuntime.cpp react/renderer/components/view/{BaseTouch,TouchEventEmitter,PointerEvent}.cpp)
for src in "${sources[@]}"; do
  obj="$out/${src##*/}.o"
  if [[ ! -f "$obj" || "$rn/$src" -nt "$obj" || events/build.sh -nt "$obj" || events/react/renderer/core/EventEmitter.h -nt "$obj" ]]; then
    clang++ "${flags[@]}" -c "$rn/$src" -o "$obj"
  fi
done
clang++ "${flags[@]}" -x c++ -c - -o "$out/base.o" < "$rn/$emitter.cpp"
clang++ "${flags[@]}" -dynamiclib events/dispatch.cpp "$out"/*.o -framework JavaScriptCore -Wl,-install_name,@rpath/libViewEvents.dylib -o .local/libViewEvents.dylib
(cd "$rn"; shasum -a 256 "${sources[@]}" "$emitter".{cpp,h}) > "$out/sha256"
