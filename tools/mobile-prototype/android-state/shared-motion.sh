#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Arena at its pinned revision, not the live checkout.
source android-state/arena-pin.sh
bash android-state/build.sh
export PROBE_ANDROID_STATE=1
exec bash pin.sh python3 android-state/shared-motion.py
