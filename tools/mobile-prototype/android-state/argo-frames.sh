#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PROBE_ARGO_ACTIVITY=1 PROBE_ANDROID_NAVIGATION=1 PROBE_LAYOUTLIB=1 PROBE_ANDROID_STATE=1 PROBE_COMPOSE=1
bash run.sh --prepare
bash android-layout/argo/run.sh --compile
bash android-state/build.sh
exec bash pin.sh python3 android-state/argo-frames.py
