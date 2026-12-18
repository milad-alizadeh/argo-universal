#!/bin/bash
# Local Layoutlib diagnostic only. The numeric keyboard extent is from the API 37 capture.
set -euo pipefail
cd "$(dirname "$0")/.."
export PROBE_ARGO_ACTIVITY=1 PROBE_ANDROID_NAVIGATION=1 PROBE_LAYOUTLIB=1 PROBE_ANDROID_STATE=1 PROBE_COMPOSE=1
export PROBE_IME_PX=606 PROBE_IME_MOTION=1 PROBE_AOT=off
export PROBE_NATIVE_WINDOW_ONLY="${PROBE_NATIVE_WINDOW_ONLY:-1}"
source android-state/arena-pin.sh
bash run.sh --prepare
bash android-layout/argo/run.sh --compile
bash android-state/build.sh
export PROBE_PHONE="focus-$(uuidgen | tr '[:upper:]' '[:lower:]')" PROBE_OPEN_TARGET=button.continue
exec bash pin.sh python3 android-state/ime-motion.py
