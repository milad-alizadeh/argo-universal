#!/bin/bash
# Argo's own kit on one page: layout events, test ids, and presses through React Android's touches.
set -euo pipefail
cd "$(dirname "$0")/.."
export PROBE_ARGO_ACTIVITY=1 PROBE_ANDROID_NAVIGATION=1 PROBE_LAYOUTLIB=1 PROBE_ANDROID_STATE=1 PROBE_COMPOSE=1
bash run.sh --prepare
bash android-layout/argo/run.sh --compile
bash android-layout/argo/launch-cache.sh
# The launch cache records the Settings page, so the page changes after it.
export PROBE_PAGE=views PROBE_OPEN_TARGET=button.add
exec bash pin.sh python3 android-state/argo-compose-views.py
