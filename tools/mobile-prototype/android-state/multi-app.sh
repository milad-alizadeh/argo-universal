#!/bin/bash
# Requires the isolated pair-local Run. No stock device, APK or network fixture.
set -euo pipefail
cd "$(dirname "$0")/.."
export JAVA_TOOL_OPTIONS="-XX:ActiveProcessorCount=2" CARGO_BUILD_JOBS=1
export PROBE_ARGO_ACTIVITY=1 PROBE_ANDROID_NAVIGATION=1 PROBE_LAYOUTLIB=1 PROBE_ANDROID_STATE=1 PROBE_COMPOSE=1
export PROBE_AOT=off PROBE_PRIVATE_CAPTURE=1 PROBE_ANDROID_REGISTRATION=1 PROBE_LINE_ACTIVITY=1
source android-state/arena-pin.sh
bash run.sh --prepare
bash arena/run.sh --prepare
bash android-state/line-activity.sh
bash android-state/build.sh
mkdir -p .local/matched
root=$(mktemp -d .local/matched/multi.XXXXXXXX)
echo "$root"
export PROBE_PHONE="focus-$(uuidgen | tr '[:upper:]' '[:lower:]')"
PROBE_NATIVE_WINDOW_ONLY=1 bash pin.sh python3 android-state/pair_activity.py | tee "$root/registration"
export PROBE_MATCHED_NAV=1
shasum -a 256 .local/host .local/line-activity/*.jar arena/.local/arena-host .local/android-state/{argo,arena}.jar agent.py fabric.mjs paired.mjs android-layout/argo/kit/compose-event.mjs > "$root/binaries"
for mode in 0 1; do
  PROBE_NATIVE_WINDOW_ONLY=$mode bash pin.sh python3 android-state/argo-compose.py | tee "$root/$mode"
  shasum -a 256 -c "$root/binaries"
done
python3 android-state/multi_compare.py "$(head -1 "$root/0")" "$(head -1 "$root/1")"
