#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PROBE_ARGO_ACTIVITY=1 PROBE_ANDROID_NAVIGATION=1 PROBE_LAYOUTLIB=1 PROBE_ANDROID_STATE=1 PROBE_COMPOSE=1
# A private theme-choice store for this run, so the device's style is what the app follows.
PROBE_APPEARANCE="appearance-$(/usr/bin/openssl rand -hex 16)"
export PROBE_APPEARANCE
source android-state/arena-pin.sh
bash run.sh --prepare
bash android-layout/argo/run.sh --compile
bash android-state/build.sh
bash android-layout/argo/launch-cache.sh
exec bash pin.sh python3 android-state/argo-compose-dark.py
