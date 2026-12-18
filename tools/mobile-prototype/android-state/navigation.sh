#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Arena at its pinned revision, not the live checkout.
source android-state/arena-pin.sh
bash android-state/build.sh
bash android-layout/run.sh --compile
export PROBE_LAYOUTLIB=1 PROBE_ANDROID_STATE=1 PROBE_ANDROID_NAVIGATION=1
if [[ ${PROBE_NO_LOCALE_EXTRA:-} == 1 ]]; then
  exec python3 benchmarks/android-launch.py
fi
exec python3 benchmarks/android-navigation.py
