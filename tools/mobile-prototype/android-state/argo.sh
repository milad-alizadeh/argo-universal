#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Arena at its pinned revision, not the live checkout.
source android-state/arena-pin.sh
export PROBE_ARGO_ACTIVITY=1 PROBE_ANDROID_NAVIGATION=1 PROBE_LAYOUTLIB=1 PROBE_ANDROID_STATE=1
bash android-layout/argo/run.sh --compile
bash android-layout/run.sh --compile
bash android-state/build.sh
exec bash pin.sh python3 android-state/tasks.py
