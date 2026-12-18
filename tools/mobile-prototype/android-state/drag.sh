#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Arena at its pinned revision, not the live checkout.
source android-state/arena-pin.sh
bash android-state/build.sh
bash android-layout/animation/build.sh
export PROBE_LAYOUTLIB=1 PROBE_ANDROID_STATE=1 PROBE_ANDROID_IME=1
exec python3 benchmarks/android-drag.py
