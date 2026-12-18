#!/bin/bash
# Argo's other Settings pages, drawn from the app's own source.
set -euo pipefail
cd "$(dirname "$0")/.."
export PROBE_ARGO_ACTIVITY=1 PROBE_ANDROID_NAVIGATION=1 PROBE_LAYOUTLIB=1 PROBE_ANDROID_STATE=1 PROBE_COMPOSE=1
bash run.sh --prepare
bash android-layout/argo/run.sh --compile
bash android-layout/argo/launch-cache.sh
exec bash pin.sh python3 android-state/argo-compose-pages.py
