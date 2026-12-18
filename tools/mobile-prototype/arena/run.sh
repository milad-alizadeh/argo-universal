#!/bin/bash
set -eu
cd "$(dirname "$0")"
unset PAIR_RUN GLASS_SCENE COMPOSER ANDROID_SCENE
export ARENA_LAYOUT=1
if [[ ${ARENA_NORMAL:-} == 1 && ${PROBE_ANDROID_STATE:-} != 1 ]]; then
  export PROBE_TOUCH=${PROBE_TOUCH:-1}
  case "$PROBE_TOUCH" in
    0) echo "adapter direct guest callbacks selected" >&2 ;;
    1) ;;
    *) echo "Invalid PROBE_TOUCH" >&2; exit 2 ;;
  esac
else
  unset PROBE_TOUCH
fi
if [[ ! -x .local/arena-host || ! -f .local/libViewEvents.dylib || -n $(find events standard stack ../lifecycle -type f ! -name "*.md" -newer .local/arena-host -print -quit) || build.sh -nt .local/arena-host || ../compose.rs -nt .local/arena-host || ../main.rs -nt .local/arena-host || labels.h -nt .local/arena-host || accessibility.h -nt .local/arena-host || layout.mm -nt .local/arena-host || ../surface.m -nt .local/arena-host || ../input/field.m -nt .local/arena-host || ../input/UIKit/UIKit.h -nt .local/arena-host || ../android-layout/Editor.h -nt .local/arena-host || ../android-layout/Opacity.h -nt .local/arena-host || paint.m -nt .local/arena-host ]]; then bash build.sh; fi
# Compile the local JVM inputs before the first agent action deadline.
if [[ ${PROBE_ANDROID_STATE:-} == 1 ]]; then bash ../android-layout/run.sh --compile; fi
if [[ ${1:-} == --prepare ]]; then exit 0; fi
exec python3 ../agent.py
