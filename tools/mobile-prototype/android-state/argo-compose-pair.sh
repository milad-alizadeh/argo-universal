#!/bin/bash
# Argo on a phone that never paired: Add a Server, the code typed by hand, and the address dialog.
set -euo pipefail
cd "$(dirname "$0")/.."
export PROBE_ARGO_ACTIVITY=1 PROBE_ANDROID_NAVIGATION=1 PROBE_LAYOUTLIB=1 PROBE_ANDROID_STATE=1 PROBE_COMPOSE=1
source android-state/arena-pin.sh
bash run.sh --prepare
bash android-layout/argo/run.sh --compile
bash android-state/build.sh
# Cache recording launches a paired Settings guest. This fresh-phone test skips it.
export PROBE_PHONE="focus-$(uuidgen | tr '[:upper:]' '[:lower:]')" PROBE_OPEN_TARGET=button.continue
exec bash pin.sh python3 android-state/argo-compose-pair.py
