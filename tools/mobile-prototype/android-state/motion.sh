#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Arena at its pinned revision, not the live checkout.
source android-state/arena-pin.sh
bash android-state/build.sh
for app in argo arena; do
  result=$(printf 'initial\nmotion\nscale 0,0\nscale 0.0\nbackground\nscale 1\nforeground\nmotion\nscale 0\nscale invalid\n' | bash android-state/run.sh "$app")
  [[ "$result" == $'active\nfalse 0\ntrue 1\ntrue 0\nblur background\ntrue 0\nactive focus\nfalse 1\ntrue 1\nfalse 1' ]]
done
export PROBE_ANDROID_STATE=1 PROBE_MOTION_TRACE=1
exec bash pin.sh python3 android-state/motion.py
