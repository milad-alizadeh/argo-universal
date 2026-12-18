#!/bin/bash
# Source from the paired Compose suite before compiling either Android peer.
arena_repo=${ARENA_ROOT:-/Users/milad/Developer/arena-mobile}
arena_rev=9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3
arena_pin="$PWD/.local/arena-$arena_rev"
if [[ ! -d $arena_pin ]]; then
  stage=$(mktemp -d "$PWD/.local/arena-stage.XXXXXXXX")
  git -C "$arena_repo" archive "$arena_rev" index.js app.json package.json src assets android/app/src/main/java android/app/src/main/assets/fonts | tar -xf - -C "$stage"
  ln -s "$arena_repo/node_modules" "$stage/node_modules"
  mv "$stage" "$arena_pin"
fi
# The Mac host compiles RN C++ layout code against these already installed headers.
headers=ios/Pods/Headers/Public/ReactNativeDependencies
if [[ ! -e "$arena_pin/$headers" ]]; then
  mkdir -p "$arena_pin/${headers%/*}"
  ln -s "$arena_repo/$headers" "$arena_pin/$headers"
fi
test -f "$arena_pin/$headers/glog/logging.h"
test -f "$arena_pin/node_modules/react-native/package.json"
export ARENA_ROOT="$arena_pin"
echo "source Arena $arena_rev from $ARENA_ROOT" >&2
