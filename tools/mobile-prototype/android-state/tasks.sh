#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Arena at its pinned revision, not the live checkout.
source android-state/arena-pin.sh
export PROBE_LAYOUTLIB=1 PROBE_ANDROID_NAVIGATION=1 PROBE_ANDROID_STATE=1
bash android-state/build.sh
bash android-layout/run.sh --compile
exec bash pin.sh python3 android-state/tasks.py
